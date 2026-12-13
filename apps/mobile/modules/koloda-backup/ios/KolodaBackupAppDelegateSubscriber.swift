import ExpoModulesCore

// Keeps the app's Documents directory, which holds the library (`koloda.db`, its WAL files, the stored media, and
// `preferences.json`), out of iCloud and computer backups, as `android.allowBackup` does on Android.
// WHY: a restore onto another phone would bring back the database with the old phone's device identity, so two phones
// would sync as one device, without the Keychain items, which never leave this phone (apps/mobile/README.md).
// INVARIANT: it runs at every launch, background launches too, before JS opens the database; marking the directory
// covers the files the app creates in it later.
public class KolodaBackupAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    var documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    do {
      try documents.setResourceValues(values)
    } catch {
      // WHY: a launch must not fail over a backup flag; the next launch tries again.
      NSLog("Koloda: could not exclude the library from backups: \(error)")
    }
    return true
  }
}
