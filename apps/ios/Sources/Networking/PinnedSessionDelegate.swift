import Foundation
import Security

/// Accepts the gateway's self-signed certificate only when the leaf matches
/// the DER file bundled from the ECS host. This replaces system trust for the
/// public IP; it does not weaken ATS for any other host.
final class PinnedSessionDelegate: NSObject, URLSessionDelegate {
    static let shared = PinnedSessionDelegate()

    private let pinnedCertificate: Data? = {
        guard let url = Bundle.main.url(forResource: "gateway", withExtension: "cer") else {
            return nil
        }
        return try? Data(contentsOf: url)
    }()

    func urlSession(
        _ session: URLSession,
        didReceive challenge: URLAuthenticationChallenge,
        completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void
    ) {
        guard challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust,
              let trust = challenge.protectionSpace.serverTrust,
              let pinnedCertificate else {
            completionHandler(.performDefaultHandling, nil)
            return
        }

        let chain = SecTrustCopyCertificateChain(trust) as? [SecCertificate]
        guard let leaf = chain?.first,
              SecCertificateCopyData(leaf) as Data == pinnedCertificate else {
            completionHandler(.cancelAuthenticationChallenge, nil)
            return
        }

        completionHandler(.useCredential, URLCredential(trust: trust))
    }
}
