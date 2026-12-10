import Foundation
import Security

/// Server trust: the bundled certificate is installed as the only anchor and
/// the challenge's trust (including its host policy) is evaluated against it.
/// Client trust: present the injected client identity so nginx can
/// authenticate the device without a typed token.
final class PinnedSessionDelegate: NSObject, URLSessionDelegate {
    static let shared = PinnedSessionDelegate()

    private let pinnedCertificate: SecCertificate? = {
        guard let url = Bundle.main.url(forResource: "gateway", withExtension: "cer"),
              let data = try? Data(contentsOf: url) else {
            return nil
        }
        return SecCertificateCreateWithData(nil, data as CFData)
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
                completionHandler(.cancelAuthenticationChallenge, nil)
                return
            }
            SecTrustSetAnchorCertificates(trust, [pinnedCertificate] as CFArray)
            SecTrustSetAnchorCertificatesOnly(trust, true)
            var error: CFError?
            guard SecTrustEvaluateWithError(trust, &error) else {
                completionHandler(.cancelAuthenticationChallenge, nil)
                return
            }
            completionHandler(.useCredential, URLCredential(trust: trust))

        default:
            completionHandler(.performDefaultHandling, nil)
        }
    }
}
