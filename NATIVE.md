# Blueprint Capacitor + widget (belum di-build atau diuji)

## Setup
    npm init -y
    npm i @capacitor/core @capacitor/app && npm i -D @capacitor/cli
    npx cap init "Life Planner" com.oksuzee.lifeplanner --web-dir www
    npm i @capacitor/ios @capacitor/android
    mkdir -p www && cp -r index.html styles.css manifest.webmanifest privacy-policy.html terms.html js icons www/
    npx cap add ios && npx cap add android && npx cap sync
Ulangi `cp` + `cap sync` setiap kode web berubah.

## Wajib: login Google
Popup GIS ditolak Google di WebView (`disallowed_useragent`). Ganti `requestOauthToken` di native dengan plugin Google Sign-In native (buat OAuth client iOS dan Android). Token tidak pernah dikirim ke widget; widget hanya membaca ringkasan, jadi tidak pernah memicu login.
Penyimpanan WebView terpisah dari Safari/Chrome: pindahkan data lewat Ekspor/Impor atau Drive.
Saat logout, kirim ringkasan kosong agar widget tidak menampilkan data lama.

## Deep link
Daftarkan skema `lifeplanner` (Info.plist URL Types; intent-filter VIEW di Android), lalu di JS:

    window.Capacitor?.Plugins?.App?.addListener('appUrlOpen', ({ url }) => { location.hash = new URL(url).hostname; });

Uji juga cold start dengan `App.getLaunchUrl()`.

## iOS: bridge (target App, aktifkan App Group `group.com.oksuzee.lifeplanner` di App dan Widget)
```swift
import Capacitor
import WidgetKit
@objc(WidgetBridge) class WidgetBridge: CAPPlugin, CAPBridgedPlugin {
  let identifier = "WidgetBridge"; let jsName = "WidgetBridge"
  let pluginMethods = [CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise)]
  @objc func save(_ call: CAPPluginCall) {
    UserDefaults(suiteName: "group.com.oksuzee.lifeplanner")?.set(call.getString("json"), forKey: "summary")
    WidgetCenter.shared.reloadAllTimelines(); call.resolve()
  }
}
class MainViewController: CAPBridgeViewController {  // pakai di Main.storyboard
  override func capacitorDidLoad() { bridge?.registerPluginInstance(WidgetBridge()) }
}
```
## iOS: widget (iOS 17+)
```swift
import WidgetKit
import SwiftUI
struct Summary: Codable { var date: String; var remaining: Int; var progress: Int; var streak: Int }
struct Entry: TimelineEntry { let date: Date; let s: Summary? }
struct Provider: TimelineProvider {
  func load() -> Entry {
    let j = UserDefaults(suiteName: "group.com.oksuzee.lifeplanner")?.string(forKey: "summary")
    return Entry(date: .now, s: j.flatMap { try? JSONDecoder().decode(Summary.self, from: Data($0.utf8)) })
  }
  func placeholder(in c: Context) -> Entry { Entry(date: .now, s: nil) }
  func getSnapshot(in c: Context, completion: @escaping (Entry) -> Void) { completion(load()) }
  func getTimeline(in c: Context, completion: @escaping (Timeline<Entry>) -> Void) {
    completion(Timeline(entries: [load()], policy: .after(.now.addingTimeInterval(1800))))
  }
}
@main struct PlannerWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "planner", provider: Provider()) { e in
      VStack(alignment: .leading) {
        Text("\(e.s?.remaining ?? 0) tugas").font(.title2.bold())
        Text("Progres \(e.s?.progress ?? 0)% · Streak \(e.s?.streak ?? 0)").font(.caption)
        Text("Data \(e.s?.date ?? "belum ada")").font(.caption2)
      }.containerBackground(.background, for: .widget).widgetURL(URL(string: "lifeplanner://today"))
    }.supportedFamilies([.systemSmall, .systemMedium])
  }
}
```
## Android: bridge
```kotlin
@CapacitorPlugin(name = "WidgetBridge")
class WidgetBridge : Plugin() {
  @PluginMethod fun save(call: PluginCall) {
    context.getSharedPreferences("planner", 0).edit().putString("summary", call.getString("json")).apply()
    CoroutineScope(Dispatchers.Default).launch { PlannerWidget().updateAll(context) }
    call.resolve()
  }
}
// MainActivity: registerPlugin(WidgetBridge::class.java) sebelum super.onCreate(...)
```
## Android: Glance (`androidx.glance:glance-appwidget`, aktifkan Compose)
```kotlin
class PlannerWidget : GlanceAppWidget() {
  override suspend fun provideGlance(context: Context, id: GlanceId) {
    val s = JSONObject(context.getSharedPreferences("planner", 0).getString("summary", null) ?: "{}")
    val open = Intent(Intent.ACTION_VIEW, Uri.parse("lifeplanner://today")).setPackage(context.packageName)
    provideContent {
      Column(GlanceModifier.fillMaxSize().background(Color.White).padding(12.dp).clickable(actionStartActivity(open))) {
        Text("${s.optInt("remaining")} tugas")
        Text("Progres ${s.optInt("progress")}% · Streak ${s.optInt("streak")}")
        Text("Data ${s.optString("date", "belum ada")}")
      }
    }
  }
}
class PlannerReceiver : GlanceAppWidgetReceiver() { override val glanceAppWidget = PlannerWidget() }
```
Daftarkan receiver di AndroidManifest (APPWIDGET_UPDATE) beserta `res/xml/planner_info.xml` (minWidth 110dp, updatePeriodMillis 1800000).
