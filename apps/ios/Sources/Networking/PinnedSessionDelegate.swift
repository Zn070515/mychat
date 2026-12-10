import Foundation
import Security

/// Server trust: accept the gateway's self-signed certificate only when the
/// leaf matches the bundled DER. Client trust: present the injected client
/// identity so nginx can authenticate the device without a typed token.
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
        switch challenge.protectionSpace.authenticationMethod {
        case NSURLAuthenticationMethodClientCertificate:
            guard let client = ClientIdentity.shared else {
                completionHandler(.cancelAuthenticationChallenge, nil)
                return
            }
            let credential = URLCredential(
                identity: client.identity,
                certificates: client.certificates,
                persistence: .none
            )
            completionHandler(.useCredential, credential)

        case NSURLAuthenticationMethodServerTrust:
            guard let trust = challenge.protectionSpace.serverTrust,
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

        default:
            completionHandler(.performDefaultHandling, nil)
        }
    }
}
