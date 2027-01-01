import Capacitor
import DeclaredAgeRange

/// Whether a law makes this app ask the store how old the person is. The age range plugin cannot tell: see src/lib/phone.ts.
@objc(AgeLawPlugin)
class AgeLawPlugin: CAPInstancePlugin, CAPBridgedPlugin {
    let identifier = "AgeLawPlugin"
    let jsName = "AgeLaw"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "applies", returnType: CAPPluginReturnPromise)]

    @objc func applies(_ call: CAPPluginCall) {
        guard #available(iOS 26.2, *) else { return call.resolve(["value": false]) }
        Task {
            call.resolve(["value": (try? await AgeRangeService.shared.isEligibleForAgeFeatures) ?? false])
        }
    }
}
