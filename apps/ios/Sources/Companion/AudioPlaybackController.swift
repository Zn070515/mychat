import AVFoundation
import Foundation
import Observation

/// Downloads a voice attachment over the pinned session and plays it locally.
/// One clip at a time keeps the transcript calm.
@MainActor
@Observable
final class AudioPlaybackController {
    static let shared = AudioPlaybackController()

    private(set) var playingAttachmentID: String?

    private let session: URLSession
    private var player: AVAudioPlayer?
    private var resetTask: Task<Void, Never>?

    private init() {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 15
        configuration.waitsForConnectivity = true
        self.session = URLSession(
            configuration: configuration,
            delegate: PinnedSessionDelegate.shared,
            delegateQueue: nil
        )
    }

    func toggle(_ attachment: GatewayAttachment) async {
        if playingAttachmentID == attachment.id {
            stop()
            return
        }

        stop()
        guard let url = URL(string: attachment.url, relativeTo: AppConfig.baseURL) else {
            return
        }

        do {
            let (data, response) = try await session.data(from: url)
            guard let http = response as? HTTPURLResponse,
                  (200..<300).contains(http.statusCode) else {
                return
            }

            let ext = attachment.mime.contains("wav") ? "wav" : "mp3"
            let file = FileManager.default.temporaryDirectory
                .appendingPathComponent("mychat-\(attachment.id).\(ext)")
            try data.write(to: file, options: .atomic)

            let audioSession = AVAudioSession.sharedInstance()
            try? audioSession.setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
            try? audioSession.setActive(true)

            let player = try AVAudioPlayer(contentsOf: file)
            player.prepareToPlay()
            guard player.play() else { return }

            self.player = player
            playingAttachmentID = attachment.id

            resetTask = Task { [weak self] in
                try? await Task.sleep(for: .seconds(max(0.2, player.duration)))
                guard !Task.isCancelled else { return }
                if self?.playingAttachmentID == attachment.id {
                    self?.stop()
                }
            }
        } catch {
            stop()
        }
    }

    func stop() {
        resetTask?.cancel()
        resetTask = nil
        player?.stop()
        player = nil
        playingAttachmentID = nil
        try? AVAudioSession.sharedInstance().setActive(
            false,
            options: [.notifyOthersOnDeactivation]
        )
    }
}
