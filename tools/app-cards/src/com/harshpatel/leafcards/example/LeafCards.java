package com.harshpatel.leafcards.example;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Bundle;
import android.text.TextUtils;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Two cards for Leaf (docs/EXTERNAL_CARDS.md): a counter shared with the app's own screen, and the battery. */
public class LeafCards extends ContentProvider {
  private static final Uri CARDS = Uri.parse("content://com.harshpatel.leafcards.example.leafcards");

  private static final String DESCRIPTION =
      "<cards version='1'>"
          + "<card kind='counter' title='Counter' icon='plus' half='true' ataglance='true' assistant='true' data='true' about='Counts up. The same number as in the app.'>"
          + "<setting key='step' type='number' label='Count by' default='1' min='1' max='10' step='1'/>"
          + "</card>"
          + "<card kind='battery' title='Battery' icon='zap' half='true' assistant='true' data='true' about='How charged this phone is.'/>"
          + "</cards>";

  // ---------------------------------------------------------------- Leaf's questions

  /** `path` says which card, and which of its addresses. Anything it doesn't know gets no answer. */
  @Override
  public Bundle call(String method, String path, Bundle extras) {
    if (!"leaf".equals(method) || path == null || extras == null) return null;
    try {
      String xml = answer(path, new JSONObject(extras.getString("json", "{}")));
      if (xml == null) return null;
      Bundle answer = new Bundle();
      answer.putString("xml", xml);
      return answer;
    } catch (JSONException e) {
      return null;
    }
  }

  private String answer(String path, JSONObject request) throws JSONException {
    String ask = request.optString("ask");
    switch (path) {
      case "":
        return DESCRIPTION;
      case "counter":
        if (ask.equals("event")) tapped(request);
        return counter(step(request));
      case "counter/ataglance":
        if (ask.equals("event")) tapped(request);
        return glance();
      case "counter/assistant":
        return ask.equals("actions") ? COUNTER_PHRASES : counterReply(request);
      case "counter/data":
        return stored(request);
      case "battery/data":
        return "<data version='1'/>"; // It keeps nothing.
      case "battery":
        return battery();
      case "battery/assistant":
        return ask.equals("actions") ? BATTERY_PHRASES : "<reply version='1' say='" + level() + "%" + (charging() ? " and charging" : "") + "'/>";
      default:
        return null;
    }
  }

  private void tapped(JSONObject request) throws JSONException {
    String action = request.getJSONObject("event").getString("action");
    if (action.equals("add")) setCount(getContext(), count(getContext()) + step(request));
    if (action.equals("reset")) setCount(getContext(), 0);
  }

  private static int step(JSONObject request) {
    JSONObject settings = request.optJSONObject("settings");
    return settings == null ? 1 : settings.optInt("step", 1);
  }

  // ---------------------------------------------------------------- the counter

  /** No refreshAfter: `setCount` tells Leaf when there's something new. */
  private String counter(int step) {
    int count = count(getContext());
    String number = "<text style='big'>" + count + "</text>";
    String add = "<button icon='plus' kind='main' action='add'>Add " + step + "</button>";
    return "<card version='1' summary='" + count + "'>"
        + "<pinned><text tone='muted' grow='true'>" + count + "</text>" + add + "</pinned>"
        + "<half>" + number + add + "</half>"
        + "<collapsed><row align='spread'>" + number + add + "</row></collapsed>"
        + "<expanded>" + number + "<row>" + add + "<button icon='refresh' action='reset' confirm='Back to zero?'>Reset</button></row>"
        + "<text style='small' tone='muted'>Open the app and add one there: this follows.</text></expanded>"
        + "</card>";
  }

  /** Something to say only at every tenth. */
  private String glance() {
    int count = count(getContext());
    boolean round = count > 0 && count % 10 == 0;
    return "<ataglance version='1' refreshAfter='3600'>"
        + (round ? "<item id='round' icon='star' title='You’ve counted to " + count + "' button='Add one' action='add'>Keep going</item>" : "")
        + "</ataglance>";
  }

  /** What the counter keeps, for Settings → Card data in Leaf, once it has erased what it's told to. */
  private String stored(JSONObject request) {
    JSONArray clear = request.optJSONArray("clear");
    if (clear != null && clear.toString().contains("\"count\"")) setCount(getContext(), 0);
    int count = count(getContext());
    return "<data version='1'>" + (count == 0 ? "" : "<item id='count' title='The count' size='4'>" + count + "</item>") + "</data>";
  }

  private static final String COUNTER_PHRASES =
      "<assistant version='1'>"
          + "<action id='add' label='Add to the counter'><say>add {number} to the counter</say></action>"
          + "<action id='read' label='Read the counter'><say>what is the counter at</say></action>"
          + "<action id='reset' label='Reset the counter' confirm='Put the counter back to zero?'><say>reset the counter</say></action>"
          + "</assistant>";

  private String counterReply(JSONObject request) throws JSONException {
    Context context = getContext();
    String said = request.getJSONObject("inputs").optString("number");
    switch (request.getString("action")) {
      case "add":
        // What was said can be anything: read it, and escape it before it's put in an answer.
        if (!said.matches("\\d{1,4}")) return "<reply version='1' say='I need a number, like 5.'><line>" + TextUtils.htmlEncode(said) + " isn’t one</line></reply>";
        setCount(context, count(context) + Integer.parseInt(said));
        break;
      case "reset":
        setCount(context, 0);
        break;
      default:
        break;
    }
    return "<reply version='1' say='The counter is at " + count(context) + ".'/>";
  }

  private static SharedPreferences saved(Context context) {
    return context.getSharedPreferences("counter", Context.MODE_PRIVATE);
  }

  static int count(Context context) {
    return saved(context).getInt("count", 0);
  }

  static void setCount(Context context, int count) {
    saved(context).edit().putInt("count", Math.min(count, 1_000_000)).apply();
    context.getContentResolver().notifyChange(Uri.withAppendedPath(CARDS, "counter"), null);
    context.getContentResolver().notifyChange(Uri.withAppendedPath(CARDS, "counter/ataglance"), null);
  }

  // ---------------------------------------------------------------- the battery

  private static final String BATTERY_PHRASES =
      "<assistant version='1'><action id='level' label='Check the battery'><say>how charged is my phone</say><say>what is my battery level</say></action></assistant>";

  private int level() {
    return getContext().getSystemService(BatteryManager.class).getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
  }

  private boolean charging() {
    Intent battery = getContext().registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
    return battery != null && battery.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0;
  }

  private String battery() {
    int level = level();
    String tone = level <= 20 && !charging() ? "bad" : "good";
    String now = charging() ? "Charging" : "On battery";
    return "<card version='1' summary='" + level + "% at " + now + "' refreshAfter='120'>"
        + "<pinned><text tone='" + tone + "'>" + level + "%</text><text tone='muted'>" + now + "</text><progress value='" + level / 100.0 + "'/></pinned>"
        + "<text style='big' tone='" + tone + "'>" + level + "%</text>"
        + "<progress value='" + level / 100.0 + "' tone='" + tone + "'/>"
        + "<text style='small' tone='muted'>" + now + "</text>"
        + "</card>";
  }

  // ---------------------------------------------------------------- the rest of a provider, which isn't used

  @Override
  public boolean onCreate() {
    return true;
  }

  @Override
  public Cursor query(Uri uri, String[] columns, String where, String[] args, String order) {
    return null;
  }

  @Override
  public String getType(Uri uri) {
    return null;
  }

  @Override
  public Uri insert(Uri uri, ContentValues values) {
    return null;
  }

  @Override
  public int delete(Uri uri, String where, String[] args) {
    return 0;
  }

  @Override
  public int update(Uri uri, ContentValues values, String where, String[] args) {
    return 0;
  }
}
