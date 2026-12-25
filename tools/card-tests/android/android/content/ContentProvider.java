package android.content;

import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;

public abstract class ContentProvider {
  private Context context;
  /** Who's asking. Android works this out for itself. */
  public String caller;
  public void attach(Context context) { this.context = context; }
  public final Context getContext() { return context; }
  public final String getCallingPackage() { return caller; }
  public Bundle call(String method, String arg, Bundle extras) { return null; }
  public abstract boolean onCreate();
  public abstract Cursor query(Uri uri, String[] projection, String selection, String[] args, String order);
  public abstract String getType(Uri uri);
  public abstract Uri insert(Uri uri, ContentValues values);
  public abstract int delete(Uri uri, String selection, String[] args);
  public abstract int update(Uri uri, ContentValues values, String selection, String[] args);
}
