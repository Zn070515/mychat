import SwiftUI

enum VoiceBubbleMetrics {
    static func seconds(_ durationMS: Int?) -> Int {
        guard let durationMS, durationMS > 0 else { return 1 }
        return max(1, Int((Double(durationMS) / 1000).rounded(.up)))
    }

    /// WeChat-style: the bubble grows with the clip, capped at a minute.
    static func width(_ seconds: Int) -> CGFloat {
        let clamped = min(max(seconds, 1), 60)
        return 128 + CGFloat(clamped) / 60 * 92
    }
}

struct VoiceBubbleView: View {
    let attachment: GatewayAttachment
    let durationMS: Int?
    let isBot: Bool
    let shape: ChatRow.RunShape

    var body: some View {
        let seconds = VoiceBubbleMetrics.seconds(durationMS)
        let width = VoiceBubbleMetrics.width(seconds)
        let playing = AudioPlaybackController.shared.playingAttachmentID == attachment.id
        let tint = isBot ? MCColor.text : MCColor.outgoingText

        return Button {
            Task { await AudioPlaybackController.shared.toggle(attachment) }
        } label: {
            HStack(spacing: MCTheme.Space.s) {
                if isBot {
                    icon(playing: playing, tint: tint)
                    VoiceWaveform(playing: playing, color: tint)
                    Spacer(minLength: 0)
                    duration(seconds, tint: tint)
                } else {
                    duration(seconds, tint: tint)
                    Spacer(minLength: 0)
                    VoiceWaveform(playing: playing, color: tint)
                    icon(playing: playing, tint: tint)
                        .scaleEffect(x: -1, y: 1)
                }
            }
            .padding(.horizontal, MCTheme.Space.m)
            .padding(.vertical, 9)
            .frame(width: width, alignment: isBot ? .leading : .trailing)
            .background(
                UnevenRoundedRectangle.chat(isBot: isBot, shape: shape)
                    .fill(isBot ? MCColor.surfaceRaised : MCColor.outgoingBubble)
            )
            .overlay {
                if isBot {
                    UnevenRoundedRectangle.chat(isBot: isBot, shape: shape)
                        .stroke(MCColor.line, lineWidth: 0.5)
                }
            }
        }
        .buttonStyle(PressableButtonStyle())
        .accessibilityLabel(
            "语音消息，\(seconds) 秒，\(playing ? "正在播放" : "轻点播放")"
        )
    }

    private func icon(playing: Bool, tint: Color) -> some View {
        Image(systemName: playing ? "speaker.wave.3.fill" : "speaker.wave.2.fill")
            .font(.system(size: 14, weight: .medium))
            .foregroundStyle(tint)
    }

    private func duration(_ seconds: Int, tint: Color) -> some View {
        Text("\(seconds)″")
            .font(.caption.weight(.medium))
            .foregroundStyle(tint.opacity(0.75))
            .monospacedDigit()
    }
}

private struct VoiceWaveform: View {
    let playing: Bool
    let color: Color

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private let idleHeights: [CGFloat] = [6, 12, 8, 14]

    var body: some View {
        TimelineView(.animation(minimumInterval: 1 / 20, paused: !playing || reduceMotion)) { context in
            let phase = context.date.timeIntervalSinceReferenceDate
            HStack(alignment: .center, spacing: 3) {
                ForEach(idleHeights.indices, id: \.self) { index in
                    Capsule()
                        .fill(color.opacity(0.75))
                        .frame(
                            width: 3,
                            height: height(
                                index: index,
                                phase: playing && !reduceMotion ? phase : nil
                            )
                        )
                }
            }
            .frame(height: 18)
        }
    }

    private func height(index: Int, phase: TimeInterval?) -> CGFloat {
        guard let phase else { return idleHeights[index] }
        let wave = sin(phase * 7 + Double(index) * 0.9)
        return 5 + CGFloat(11 * (0.5 + 0.5 * wave))
    }
}
