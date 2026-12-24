import Capacitor
import UIKit

/// The ways out of the app that a web view does not have: a file for the share sheet
/// ("Save to Files", AirDrop, Mail) and the print dialog. What goes out is made in TypeScript.
@objc(NativeFilesPlugin)
public class NativeFilesPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NativeFilesPlugin"
    public let jsName = "NexNoteFiles"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "print", returnType: CAPPluginReturnPromise)
    ]

    @objc func share(_ call: CAPPluginCall) {
        guard let text = call.getString("data"), let data = Data(base64Encoded: text) else {
            call.reject("The file has no content")
            return
        }
        // Only a name, never a path.
        let name = (call.getString("name") ?? "").replacingOccurrences(of: "/", with: "-")
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let file = folder.appendingPathComponent(name.isEmpty || name.hasPrefix(".") ? "score\(name)" : name)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try data.write(to: file, options: .atomic)
        } catch {
            call.reject("The file could not be written", nil, error)
            return
        }
        DispatchQueue.main.async {
            guard let controller = self.bridge?.viewController, let view = controller.view else {
                try? FileManager.default.removeItem(at: folder)
                call.reject("There is no window to share from")
                return
            }
            let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            sheet.completionWithItemsHandler = { _, completed, _, error in
                try? FileManager.default.removeItem(at: folder)
                if let error = error {
                    call.reject("The file could not be handed over", nil, error)
                } else {
                    call.resolve(["completed": completed])
                }
            }
            sheet.popoverPresentationController?.sourceView = view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
            sheet.popoverPresentationController?.permittedArrowDirections = []
            controller.present(sheet, animated: true)
        }
    }

    /// The print dialog holds its delegate weakly.
    private var paper: PaperChoice?

    @objc func print(_ call: CAPPluginCall) {
        let name = call.getString("name") ?? "Nex Note"
        DispatchQueue.main.async {
            guard let webView = self.bridge?.webView else {
                call.reject("There is no page to print")
                return
            }
            let info = UIPrintInfo(dictionary: nil)
            info.jobName = name
            info.outputType = .general
            // The paper of the score, in points; A4 if the page names none.
            let size = CGSize(width: call.getDouble("width") ?? 595, height: call.getDouble("height") ?? 842)
            info.orientation = size.width > size.height ? .landscape : .portrait
            let printer = UIPrintInteractionController.shared
            printer.printInfo = info
            self.paper = PaperChoice(size: size)
            printer.delegate = self.paper
            let renderer = WholeSheetRenderer()
            renderer.addPrintFormatter(webView.viewPrintFormatter(), startingAtPageAt: 0)
            printer.printPageRenderer = renderer
            let anchor = CGRect(x: webView.bounds.maxX - 100, y: 60, width: 1, height: 1)
            let shown = printer.present(from: anchor, in: webView, animated: true) { _, completed, error in
                if let error = error {
                    call.reject("The page could not be printed", nil, error)
                } else {
                    call.resolve(["completed": completed])
                }
            }
            if !shown { call.reject("The print dialog could not be opened") }
        }
    }
}

/// The pages come with their own margins. Those of the printer on top of them would push the end
/// of every page onto a sheet of its own.
private class WholeSheetRenderer: UIPrintPageRenderer {
    override var printableRect: CGRect { paperRect }
}

private class PaperChoice: NSObject, UIPrintInteractionControllerDelegate {
    private let size: CGSize

    init(size: CGSize) {
        self.size = size
    }

    func printInteractionController(_ controller: UIPrintInteractionController, choosePaper papers: [UIPrintPaper]) -> UIPrintPaper {
        UIPrintPaper.bestPaper(forPageSize: size, withPapersFrom: papers)
    }
}
