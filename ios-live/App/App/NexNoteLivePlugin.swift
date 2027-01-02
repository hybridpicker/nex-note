import AuthenticationServices
import Capacitor
import CryptoKit
import PDFKit
import Security
import UIKit

@objc(NexNoteLiveViewController)
class NexNoteLiveViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(NexNoteLivePlugin())
    }
}

/// What the web view of Nex Note Live needs from the iPad: a Google Drive folder that is only read, a screen that
/// stays on, and the pages of a PDF. `lib/live/library.ts` decides what the files mean. Tokens never leave this file,
/// and nothing here is logged: names of scores and answers of Google are private.
@objc(NexNoteLivePlugin)
public class NexNoteLivePlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "NexNoteLivePlugin"
    public let jsName = "NexNoteLive"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "signOut", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "folders", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "chooseFolder", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pdfPages", returnType: CAPPluginReturnPromise)
    ]

    private static let folderKey = "nex-note-live-folder"
    private let drive = GoogleDrive(clientID: Bundle.main.object(forInfoDictionaryKey: "GoogleClientID") as? String ?? "")
    private var session: ASWebAuthenticationSession?

    private var folder: [String: String]? { UserDefaults.standard.dictionary(forKey: Self.folderKey) as? [String: String] }

    private func account() -> [String: Any] {
        ["signedIn": Keychain.load() != nil, "folder": folder?["name"] ?? NSNull(), "missingClient": drive.clientID.isEmpty]
    }

    @objc func status(_ call: CAPPluginCall) { call.resolve(account()) }

    @objc func signIn(_ call: CAPPluginCall) {
        guard !drive.clientID.isEmpty else { call.reject("This build has no Google client", "missing-client"); return }
        let request = SignInRequest(clientID: drive.clientID)
        DispatchQueue.main.async {
            let session = ASWebAuthenticationSession(url: request.url, callbackURLScheme: request.scheme) { address, _ in
                guard let code = address.flatMap(request.code) else { call.reject("Signing in was not finished", "sign-in"); return }
                self.run(call) {
                    try await self.drive.finishSignIn(code: code, request: request)
                    return self.account()
                }
            }
            session.presentationContextProvider = self
            self.session = session
            if !session.start() { call.reject("The sign-in cannot open now", "sign-in") }
        }
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    @objc func signOut(_ call: CAPPluginCall) {
        run(call) { await self.drive.signOut(); return [:] }
    }

    @objc func folders(_ call: CAPPluginCall) {
        let parent = call.getString("parent") ?? "root"
        run(call) { ["folders": try await self.drive.folders(in: parent)] }
    }

    @objc func chooseFolder(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let name = call.getString("name") else { call.reject("No folder"); return }
        UserDefaults.standard.set(["id": id, "name": name], forKey: Self.folderKey)
        run(call) { await self.drive.forgetListing(); return [:] }
    }

    @objc func list(_ call: CAPPluginCall) {
        guard let root = folder?["id"] else { call.reject("No folder is chosen", "folder-gone"); return }
        run(call) { ["files": try await self.drive.files(under: root)] }
    }

    @objc func read(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("No file"); return }
        run(call) { ["data": try await self.drive.content(of: id).base64EncodedString()] }
    }

    @objc func stage(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = on
            call.resolve()
        }
    }

    @objc func pdfPages(_ call: CAPPluginCall) {
        guard let data = call.getString("data").flatMap({ Data(base64Encoded: $0) }), let pdf = PDFDocument(data: data), !pdf.isLocked else {
            call.reject("The PDF cannot be read", "pdf")
            return
        }
        let width = CGFloat(min(3000, max(200, (call.getDouble("width") ?? 1000) * 2)))
        DispatchQueue.global(qos: .userInitiated).async {
            let pages: [[String: Any]] = (0..<pdf.pageCount).compactMap { index in
                autoreleasepool {
                    guard let page = pdf.page(at: index) else { return nil }
                    let box = page.bounds(for: .cropBox).size
                    let size = page.rotation % 180 == 0 ? box : CGSize(width: box.height, height: box.width)
                    guard size.width > 0, size.height > 0 else { return nil }
                    let image = page.thumbnail(of: CGSize(width: width, height: width * size.height / size.width), for: .cropBox)
                    guard let jpeg = image.jpegData(compressionQuality: 0.85) else { return nil }
                    return ["data": jpeg.base64EncodedString(), "width": size.width, "height": size.height]
                }
            }
            // A page that is missing would only be noticed on the stage.
            if pages.count == pdf.pageCount, !pages.isEmpty { call.resolve(["pages": pages]) } else { call.reject("A page cannot be drawn", "pdf") }
        }
    }

    private func run(_ call: CAPPluginCall, _ work: @escaping () async throws -> [String: Any]) {
        Task {
            do { call.resolve(try await work()) } catch {
                let failure = error as? DriveFailure ?? .offline
                call.reject("Google Drive: \(failure.rawValue)", failure.rawValue)
            }
        }
    }
}

enum DriveFailure: String, Error {
    case offline, server
    case signedOut = "signed-out"
    case folderGone = "folder-gone"
}

/// One sign-in with PKCE. An iOS client has no secret; its turned-round name is the address Google comes back to.
struct SignInRequest {
    static let scope = "https://www.googleapis.com/auth/drive.readonly"
    let scheme: String
    let verifier = SignInRequest.random()
    private let state = SignInRequest.random()
    private let clientID: String
    var redirect: String { scheme + ":/oauth2redirect" }

    init(clientID: String) {
        self.clientID = clientID
        scheme = clientID.split(separator: ".").reversed().joined(separator: ".")
    }

    var url: URL {
        var address = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
        address.queryItems = [
            URLQueryItem(name: "client_id", value: clientID), URLQueryItem(name: "redirect_uri", value: redirect),
            URLQueryItem(name: "response_type", value: "code"), URLQueryItem(name: "scope", value: Self.scope),
            URLQueryItem(name: "state", value: state), URLQueryItem(name: "code_challenge_method", value: "S256"),
            URLQueryItem(name: "code_challenge", value: Self.urlSafe(Data(SHA256.hash(data: Data(verifier.utf8)))))
        ]
        return address.url!
    }

    func code(in address: URL) -> String? {
        let items = URLComponents(url: address, resolvingAgainstBaseURL: false)?.queryItems
        guard items?.first(where: { $0.name == "state" })?.value == state else { return nil }
        return items?.first { $0.name == "code" }?.value
    }

    private static func random() -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        precondition(SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess)
        return urlSafe(Data(bytes))
    }

    private static func urlSafe(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}

/// Reads Google Drive. There is no request in here that writes, and the permission would not allow one.
actor GoogleDrive {
    nonisolated let clientID: String
    private static let folderType = "application/vnd.google-apps.folder"
    private static let maxPages = 200
    private var access = ""
    private var accessUntil = Date.distantPast
    private var refreshing: Task<Void, Error>?
    /// The last whole listing, and where the record of changes stood before it.
    private var listing: (root: String, folders: Set<String>, files: [[String: Any]], token: String)?
    private let web: URLSession = {
        let settings = URLSessionConfiguration.ephemeral
        settings.timeoutIntervalForRequest = 20
        settings.urlCache = nil
        return URLSession(configuration: settings)
    }()

    init(clientID: String) { self.clientID = clientID }

    func finishSignIn(code: String, request: SignInRequest) async throws {
        let answer = try await token(["grant_type": "authorization_code", "code": code, "code_verifier": request.verifier, "redirect_uri": request.redirect])
        guard (answer["scope"] as? String ?? "").contains(SignInRequest.scope), let refresh = answer["refresh_token"] as? String, Keychain.save(refresh) else {
            access = ""
            accessUntil = .distantPast
            throw DriveFailure.signedOut
        }
        listing = nil
    }

    func signOut() async {
        if let refresh = Keychain.load() {
            // Google forgets the permission too. Without a network the iPad still does.
            var request = URLRequest(url: URL(string: "https://oauth2.googleapis.com/revoke")!)
            request.httpMethod = "POST"
            request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
            request.httpBody = form(["token": refresh])
            _ = try? await web.data(for: request)
        }
        Keychain.remove()
        access = ""
        accessUntil = .distantPast
        listing = nil
    }

    func forgetListing() { listing = nil }

    func folders(in parent: String) async throws -> [[String: String]] {
        try await search("\(quoted(parent)) in parents and mimeType = '\(Self.folderType)' and trashed = false")
            .compactMap { item in (item["id"] as? String).flatMap { id in (item["name"] as? String).map { ["id": id, "name": $0] } } }
            .sorted { $0["name"]!.localizedStandardCompare($1["name"]!) == .orderedAscending }
    }

    /// Every file in the folder and below. What did not change is not asked for again.
    func files(under root: String) async throws -> [[String: Any]] {
        if let known = listing, known.root == root {
            let (touched, token) = try await changed(since: known.token, folders: known.folders, files: Set(known.files.compactMap { $0["id"] as? String }))
            if !touched {
                listing?.token = token
                return known.files
            }
        }
        let start = try await json("changes/startPageToken", [:])
        guard let token = start["startPageToken"] as? String else { throw DriveFailure.server }
        let top = try await json("files/\(root)", ["fields": "id,name,trashed"], missing: .folderGone)
        if top["trashed"] as? Bool == true { throw DriveFailure.folderGone }
        var open = [(id: root, name: top["name"] as? String ?? "")]
        var folders = Set<String>()
        var files: [[String: Any]] = []
        while let folder = open.popLast() {
            guard folders.insert(folder.id).inserted else { continue }
            for item in try await search("\(quoted(folder.id)) in parents and trashed = false") {
                guard let id = item["id"] as? String, let name = item["name"] as? String else { continue }
                if item["mimeType"] as? String == Self.folderType { open.append((id, name)); continue }
                guard let stamp = item["md5Checksum"] as? String else { continue }
                let time = (item["modifiedTime"] as? String).flatMap(Self.date)?.timeIntervalSince1970 ?? 0
                files.append(["id": id, "name": name, "folder": folder.name, "stamp": stamp, "modifiedAt": Int(time * 1000)])
            }
        }
        listing = (root, folders, files, token)
        return files
    }

    func content(of id: String) async throws -> Data {
        try await get("files/\(id)", ["alt": "media"])
    }

    private func changed(since first: String, folders: Set<String>, files: Set<String>) async throws -> (Bool, String) {
        var token = first
        var touched = false
        for _ in 0..<Self.maxPages {
            let answer = try await json("changes", ["pageToken": token, "pageSize": "1000", "fields": "nextPageToken,newStartPageToken,changes(fileId,file(parents))"])
            for change in answer["changes"] as? [[String: Any]] ?? [] {
                let id = change["fileId"] as? String ?? ""
                let parents = (change["file"] as? [String: Any])?["parents"] as? [String] ?? []
                if files.contains(id) || folders.contains(id) || !folders.isDisjoint(with: parents) { touched = true }
            }
            if let next = answer["nextPageToken"] as? String { token = next; continue }
            return (touched, answer["newStartPageToken"] as? String ?? token)
        }
        return (true, token)
    }

    private func search(_ query: String) async throws -> [[String: Any]] {
        var items: [[String: Any]] = []
        var page: String?
        for _ in 0..<Self.maxPages {
            var fields = ["q": query, "pageSize": "1000", "fields": "nextPageToken,incompleteSearch,files(id,name,mimeType,modifiedTime,md5Checksum)"]
            if let page = page { fields["pageToken"] = page }
            let answer = try await json("files", fields)
            // Half a listing would look as if files had been deleted.
            if answer["incompleteSearch"] as? Bool == true { throw DriveFailure.server }
            guard let found = answer["files"] as? [[String: Any]] else { throw DriveFailure.server }
            items += found
            page = answer["nextPageToken"] as? String
            if page == nil { return items }
        }
        throw DriveFailure.server
    }

    private func json(_ path: String, _ query: [String: String], missing: DriveFailure = .server) async throws -> [String: Any] {
        guard let answer = try JSONSerialization.jsonObject(with: try await get(path, query, missing: missing)) as? [String: Any] else { throw DriveFailure.server }
        return answer
    }

    private func get(_ path: String, _ query: [String: String], missing: DriveFailure = .server) async throws -> Data {
        for attempt in 0..<2 {
            try await refreshAccess()
            var address = URLComponents(string: "https://www.googleapis.com/drive/v3/\(path)")!
            address.queryItems = query.map { URLQueryItem(name: $0.key, value: $0.value) }
            var request = URLRequest(url: address.url!)
            let used = access
            request.setValue("Bearer \(used)", forHTTPHeaderField: "Authorization")
            let (data, response) = try await web.data(for: request)
            switch (response as? HTTPURLResponse)?.statusCode ?? 0 {
            case 200: return data
            case 404: throw missing
            case 401 where attempt == 0: if access == used { accessUntil = .distantPast }
            case 401: throw DriveFailure.signedOut
            default: throw DriveFailure.server
            }
        }
        throw DriveFailure.server
    }

    /// Several files are read at once; they share one renewal.
    private func refreshAccess() async throws {
        if accessUntil > Date() { return }
        if let running = refreshing { return try await running.value }
        let task = Task {
            guard let refresh = Keychain.load() else { throw DriveFailure.signedOut }
            _ = try await token(["grant_type": "refresh_token", "refresh_token": refresh])
        }
        refreshing = task
        defer { refreshing = nil }
        try await task.value
    }

    private func token(_ fields: [String: String]) async throws -> [String: Any] {
        var request = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.httpBody = form(fields.merging(["client_id": clientID]) { own, _ in own })
        let (data, response) = try await web.data(for: request)
        let answer = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        guard (response as? HTTPURLResponse)?.statusCode == 200, let fresh = answer["access_token"] as? String else {
            // The permission has run out or was taken back: only the player can give it again.
            if answer["error"] as? String == "invalid_grant" { Keychain.remove(); throw DriveFailure.signedOut }
            throw DriveFailure.server
        }
        access = fresh
        accessUntil = Date().addingTimeInterval((answer["expires_in"] as? Double ?? 600) - 60)
        return answer
    }

    private func form(_ fields: [String: String]) -> Data {
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-._~")
        return Data(fields.map { "\($0.key)=\($0.value.addingPercentEncoding(withAllowedCharacters: allowed) ?? "")" }.joined(separator: "&").utf8)
    }

    private func quoted(_ text: String) -> String {
        "'" + text.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "'", with: "\\'") + "'"
    }

    private static func date(_ text: String) -> Date? {
        let format = ISO8601DateFormatter()
        format.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return format.date(from: text)
    }
}

private enum Keychain {
    private static let item: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "app.nexnote.live.google"]

    static func save(_ text: String) -> Bool {
        remove()
        var new = item
        new[kSecValueData as String] = Data(text.utf8)
        new[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return SecItemAdd(new as CFDictionary, nil) == errSecSuccess
    }

    static func load() -> String? {
        var query = item
        query[kSecReturnData as String] = true
        var found: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func remove() { SecItemDelete(item as CFDictionary) }
}
