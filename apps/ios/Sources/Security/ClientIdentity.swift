import Foundation
import Security

/// The client certificate issued by the ECS CA. The p12 is injected into the
/// built app locally (never committed, never uploaded as a CI artifact), so a
/// CI build without it will simply report a missing identity at runtime.
struct ClientIdentity {
    let identity: SecIdentity
    let certificates: [SecCertificate]

    static let shared: ClientIdentity? = load()

    private static let passphrase = "mychat"

    private static func load() -> ClientIdentity? {
        guard let url = Bundle.main.url(forResource: "client", withExtension: "p12"),
              let data = try? Data(contentsOf: url) else {
            return nil
        }
        let options = [kSecImportExportPassphrase as String: passphrase] as CFDictionary
        var items: CFArray?
        guard SecPKCS12Import(data as CFData, options, &items) == errSecSuccess,
              let entries = items as? [[String: Any]],
              let entry = entries.first,
              let rawIdentity = entry[kSecImportItemIdentity as String] else {
            return nil
        }
        let identity = rawIdentity as! SecIdentity
        let certificates = (entry[kSecImportItemCertChain as String] as? [SecCertificate]) ?? []
        return ClientIdentity(identity: identity, certificates: certificates)
    }
}
