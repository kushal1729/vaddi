import SwiftUI
import Capacitor

struct CapacitorView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> CAPBridgeViewController {
        VaddiViewController()
    }

    func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

class VaddiViewController: CAPBridgeViewController {
    override func instanceDescriptor() -> InstanceDescriptor {
        let descriptor = super.instanceDescriptor()
        descriptor.errorPath = nil // that page tells people how to update Android
        return descriptor
    }

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(AgeLawPlugin())
        webView?.allowsBackForwardNavigationGestures = true // an iPhone has no back button
    }
}
