package android.content;

import java.util.HashMap;

/** In memory, for as long as the test runs. */
public class SharedPreferences {
  private final HashMap<String, String> values = new HashMap<>();
  public String getString(String key, String otherwise) { return values.getOrDefault(key, otherwise); }
  public Editor edit() { return new Editor(); }

  public class Editor {
    private final HashMap<String, String> changes = new HashMap<>();
    public Editor putString(String key, String value) { changes.put(key, value); return this; }
    public void apply() { values.putAll(changes); }
  }
}
