package android.content;

import android.content.pm.PackageManager;
import java.util.HashMap;

public class Context {
  public static final int MODE_PRIVATE = 0;
  private final HashMap<String, SharedPreferences> saved = new HashMap<>();
  public SharedPreferences getSharedPreferences(String name, int mode) { return saved.computeIfAbsent(name, (key) -> new SharedPreferences()); }
  public PackageManager getPackageManager() { return new PackageManager(); }
  public ContentResolver getContentResolver() { return new ContentResolver(); }
}
