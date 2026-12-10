import Foundation
import Security

/// Server trust: the bundled certificate is installed as the only anchor and
/// the challenge's trust (including its host policy) is evaluated against it.
/// If evaluation cannot use the anchor, the leaf bytes are compared directly.
/// Client trust: present the injected client identity so nginx can
/// authenticate the device without a typed token.
final class PinnedSessionDelegate: NSObject, URLSessionDelegate, URLSessionWebSocketDelegate {
    static let shared = PinnedSessionDelegate()

    /// Called on the session's delegate queue when the WebSocket handshake
    /// completes, so the UI can show "connected" before a message arrives.
    var onWebSocketOpen: (@Sendable () -> Void)?

    func urlSession(
        _ session: URLSession,
        webSocketTask: URLSessionWebSocketTask,
        didOpenWithProtocol protocol: String?
    ) {
        onWebSocketOpen?()
    }

    private let pinned: (certificate: SecCertificate, der: Data)? = {
        guard let url = Bundle.main.url(forResource: "gateway", withExtension: "cer"),
              let der = try? Data(contentsOf: url),
              let certificate = SecCertificateCreateWithData(nil, der as CFData) else {
            return nil
        }
        return (certificate, der)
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
                  let pinned else {
                completionHandler(.cancelAuthenticationChallenge, nil)
                return
            }

            SecTrustSetAnchorCertificates(trust, [pinned.certificate] as CFArray)
            SecTrustSetAnchorCertificatesOnly(trust, true)

            var error: CFError?
            if SecTrustEvaluateWithError(trust, &error) {
                completionHandler(.useCredential, URLCredential(trust: trust))
                return
            }

            // Some self-signed certificates are rejected as anchors; fall back
            // to a direct leaf comparison once evaluation has populated the chain.
            if let chain = SecTrustCopyCertificateChain(trust) as? [SecCertificate],
               let leaf = chain.first,
               SecCertificateCopyData(leaf) as Data == pinned.der {
                completionHandler(.useCredential, URLCredential(trust: trust))
                return
            }

            completionHandler(.cancelAuthenticationChallenge, nil)

        default:
            completionHandler(.performDefaultHandling, nil)
        }
    }
}
