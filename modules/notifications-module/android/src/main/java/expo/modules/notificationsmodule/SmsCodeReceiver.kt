package expo.modules.notificationsmodule

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony

/** An incoming text: hands it to [SmsCodes], which keeps only a verification code (and only when switched on). */
class SmsCodeReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
    val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent) ?: return
    if (messages.isEmpty()) return
    val sender = messages.first().originatingAddress ?: ""
    val body = messages.joinToString("") { it.messageBody ?: "" }
    SmsCodes.handle(context, sender, body, System.currentTimeMillis())
  }
}
