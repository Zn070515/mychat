import Foundation

/// One quiet caption for the two delivery facts the gateway projects.
/// Transport failure wins; runtime facts are stronger than transport facts.
enum DeliveryStatus {
    static func label(transport: String?, runtime: String?) -> String? {
        if transport == "failed" {
            return "未发送"
        }

        switch runtime {
        case "replied":
            return "已回复"
        case "accepted":
            return "已送达"
        case "failed":
            return "未送达"
        default:
            break
        }

        switch transport {
        case "sent":
            return "已发送"
        case "pending":
            return "待发送"
        default:
            return nil
        }
    }
}
