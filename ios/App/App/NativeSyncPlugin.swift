import Capacitor
import UIKit
import UniformTypeIdentifiers

/// The folder that keeps the libraries of several devices alike (`lib/score-sync.ts` decides what goes
/// in it). The user chooses it once in the Files dialog, usually in iCloud Drive; a bookmark keeps the
/// permission. The web view gets the name of the folder and plain file names, never a path.
@objc(NativeSyncPlugin)
public class NativeSyncPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    public let identifier = "NativeSyncPlugin"
    public let jsName = "NexNoteSync"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "choose", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "forget", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnPromise)
    ]

    private static let bookmarkKey = "nex-note-sync-folder"
    private static let subfolder = "Nex Note Sync"
    private enum Failure: Error { case noFolder, badName, noData }

    /// Reading may wait for a download, so nothing of this runs on the main thread.
    private let work = DispatchQueue(label: "app.nexnote.sync", qos: .utility)
    private var choosing: CAPPluginCall?

    @objc func status(_ call: CAPPluginCall) {
        work.async { call.resolve(["folder": (try? self.chosenFolder())?.lastPathComponent ?? NSNull()]) }
    }

    @objc func choose(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.choosing == nil, let controller = self.bridge?.viewController else {
                call.reject("The folder dialog cannot open now")
                return
            }
            self.choosing = call
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder])
            picker.delegate = self
            controller.present(picker, animated: true)
        }
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        choosing?.resolve(["ok": false])
        choosing = nil
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let call = choosing else { return }
        choosing = nil
        guard let folder = urls.first else {
            call.resolve(["ok": false])
            return
        }
        let allowed = folder.startAccessingSecurityScopedResource()
        defer { if allowed { folder.stopAccessingSecurityScopedResource() } }
        do {
            UserDefaults.standard.set(try folder.bookmarkData(), forKey: Self.bookmarkKey)
            call.resolve(["ok": true, "folder": folder.lastPathComponent])
        } catch {
            call.reject("The folder cannot be used", nil, error)
        }
    }

    @objc func forget(_ call: CAPPluginCall) {
        UserDefaults.standard.removeObject(forKey: Self.bookmarkKey)
        call.resolve()
    }

    @objc func list(_ call: CAPPluginCall) {
        run(call) { folder in
            let keys: Set<URLResourceKey> = [.contentModificationDateKey, .fileSizeKey, .ubiquitousItemDownloadingStatusKey]
            var files: [[String: Any]] = []
            for url in try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: Array(keys)) {
                var name = url.lastPathComponent
                // `.name.icloud` stands for a file that is not on this iPad yet.
                let placeholder = name.hasPrefix(".") && name.hasSuffix(".icloud")
                if placeholder { name = String(name.dropFirst().dropLast(".icloud".count)) }
                guard Self.isSyncFile(name) else { continue }
                let values = try? url.resourceValues(forKeys: keys)
                if placeholder || (values?.ubiquitousItemDownloadingStatus ?? .current) != .current {
                    try? FileManager.default.startDownloadingUbiquitousItem(at: url)
                    files.append(["name": name, "stamp": "pending", "pending": true])
                } else {
                    let time = Int((values?.contentModificationDate?.timeIntervalSince1970 ?? 0) * 1000)
                    files.append(["name": name, "stamp": "\(time)-\(values?.fileSize ?? 0)"])
                }
            }
            return ["files": files]
        }
    }

    @objc func read(_ call: CAPPluginCall) {
        run(call) { folder in
            let file = try Self.file(call.getString("name"), in: folder)
            var data: Data?
            var failure: Error?
            var refused: NSError?
            NSFileCoordinator().coordinate(readingItemAt: file, options: .withoutChanges, error: &refused) { url in
                do { data = try Data(contentsOf: url) } catch { failure = error }
            }
            if let error = refused ?? failure { throw error }
            guard let data = data, let text = String(data: data, encoding: .utf8) else { throw Failure.noData }
            return ["data": text]
        }
    }

    @objc func write(_ call: CAPPluginCall) {
        run(call) { folder in
            let file = try Self.file(call.getString("name"), in: folder)
            guard let data = call.getString("data")?.data(using: .utf8), !data.isEmpty else { throw Failure.noData }
            var failure: Error?
            var refused: NSError?
            NSFileCoordinator().coordinate(writingItemAt: file, options: .forReplacing, error: &refused) { url in
                do { try data.write(to: url, options: .atomic) } catch { failure = error }
            }
            if let error = refused ?? failure { throw error }
            return [:]
        }
    }

    private func run(_ call: CAPPluginCall, _ action: @escaping (URL) throws -> [String: Any]) {
        work.async {
            do {
                let chosen = try self.chosenFolder()
                let allowed = chosen.startAccessingSecurityScopedResource()
                defer { if allowed { chosen.stopAccessingSecurityScopedResource() } }
                var folder = chosen
                if chosen.lastPathComponent != Self.subfolder {
                    // Never make the chosen folder again when it is away, only the one inside it.
                    _ = try chosen.checkResourceIsReachable()
                    folder = chosen.appendingPathComponent(Self.subfolder, isDirectory: true)
                    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                }
                call.resolve(try action(folder))
            } catch {
                call.reject("The shared folder cannot be reached", nil, error)
            }
        }
    }

    private func chosenFolder() throws -> URL {
        guard let bookmark = UserDefaults.standard.data(forKey: Self.bookmarkKey) else { throw Failure.noFolder }
        var stale = false
        let folder = try URL(resolvingBookmarkData: bookmark, bookmarkDataIsStale: &stale)
        if stale {
            let allowed = folder.startAccessingSecurityScopedResource()
            defer { if allowed { folder.stopAccessingSecurityScopedResource() } }
            if let fresh = try? folder.bookmarkData() { UserDefaults.standard.set(fresh, forKey: Self.bookmarkKey) }
        }
        return folder
    }

    private static func isSyncFile(_ name: String) -> Bool {
        name.range(of: "^[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.json$", options: .regularExpression) != nil
    }

    private static func file(_ name: String?, in folder: URL) throws -> URL {
        guard let name = name, isSyncFile(name) else { throw Failure.badName }
        return folder.appendingPathComponent(name, isDirectory: false)
    }
}
