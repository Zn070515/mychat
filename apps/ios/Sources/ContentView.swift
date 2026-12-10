import SwiftData
import SwiftUI

struct ContentView: View {
    @Environment(\.modelContext) private var modelContext
    @Query(sort: \TestRecord.createdAt, order: .reverse) private var records: [TestRecord]

    var body: some View {
        NavigationStack {
            VStack(spacing: 16) {
                Text("MyChat")
                    .font(.largeTitle)
                Text("Phase 0 · Wave A")
                    .foregroundStyle(.secondary)
                Text("本地测试数据：\(records.count) 条")
                    .font(.headline)
                Button("写入一条本地测试数据") {
                    let record = TestRecord(
                        text: "本地测试 \(Date.now.formatted(date: .omitted, time: .standard))"
                    )
                    modelContext.insert(record)
                    try? modelContext.save()
                }
                .buttonStyle(.borderedProminent)
                List(records, id: \.persistentModelID) { record in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(record.text)
                        Text(record.createdAt.formatted(date: .abbreviated, time: .standard))
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
                .listStyle(.plain)
            }
            .padding()
            .navigationTitle("MyChat")
        }
    }
}

#Preview {
    ContentView()
        .modelContainer(for: TestRecord.self, inMemory: true)
}
