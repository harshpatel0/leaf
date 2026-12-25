package android.content.pm;

/** Every app is signed by whoever it's asked about, so who's calling is what the tests change. */
public class PackageManager {
  public static final int CERT_INPUT_SHA256 = 1;
  public boolean hasSigningCertificate(String packageName, byte[] certificate, int type) { return certificate.length == 32; }
}
