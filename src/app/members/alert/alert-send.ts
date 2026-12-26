import { AlertController, Platform } from '@ionic/angular';
import { Observable } from 'rxjs';
import { today, dayOf } from 'src/app/shared/time';

// Shared by the three alert pages (vaccine, follow-up, birthday): per-channel sent ticks,
// the "already sent today" check, and the Call button. See ALERT_CHANNEL_TICKS_SPEC.md.

// A tick shows only for a stamp on today's PKT date; stamps are never cleared server-side.
export function sentToday(stamp: any): boolean {
  return !!stamp && dayOf(stamp) === today();
}

// Re-reads the row's stamps from the server (another PA or the doctor may have sent since the
// list loaded), copies them onto the row, and if `field` is stamped today asks before sending
// again. Resolves true = go ahead. A failed status read never blocks the send.
export function confirmIfSentToday(
  alertCtrl: AlertController,
  status$: Observable<any>,
  row: any,
  fields: string[],
  field: string,
  channel: 'email' | 'whatsapp' | 'sms' | 'call',
  name: string
): Promise<boolean> {
  return new Promise<boolean>(resolve => {
    const ask = async () => {
      if (!sentToday(row[field])) { resolve(true); return; }
      const isCall = channel === 'call';
      const label = channel === 'email' ? 'Email' : channel === 'whatsapp' ? 'WhatsApp' : 'SMS';
      const a = await alertCtrl.create({
        header: isCall ? 'Already called today' : label + ' already sent today',
        message: isCall
          ? name + ' was already called today. Call again?'
          : name + ' was already sent ' + (channel === 'email' ? 'an' : 'a') + ' ' + label + ' today. Send again?',
        backdropDismiss: false,
        buttons: [
          { text: 'Cancel', role: 'cancel', handler: () => resolve(false) },
          { text: isCall ? 'Call again' : 'Send again', handler: () => resolve(true) }
        ]
      });
      await a.present();
    };
    status$.subscribe(
      res => {
        const d = res && res.IsSuccess ? res.ResponseData : null;
        if (d) {
          fields.forEach(f => { if (d.hasOwnProperty(f)) { row[f] = d[f]; } });
        }
        ask();
      },
      () => ask()
    );
  });
}

// Dialable number: keeps a number that already starts with '+', otherwise country code
// (default 92) + the number without leading zeros.
export function telNumber(mobile: string, countryCode: string): string {
  const raw = (mobile || '').trim();
  if (raw.startsWith('+')) return raw.replace(/[^\d+]/g, '');
  const m = raw.replace(/\D/g, '').replace(/^0+/, '');
  const cc = (countryCode || '92').replace(/\D/g, '') || '92';
  return '+' + cc + m;
}

// Opens the phone's dialer. tel: works in mobile browsers and the app WebView; the Cordova
// CallNumber plugin used elsewhere does nothing on the web build.
export function openDialer(number: string): void {
  window.location.href = 'tel:' + number;
}

// Opens WhatsApp or the Messages app with a reminder the API wrote (AlertText routes, ALERT_APP_LINK_SPEC.md v2).
export function openReadyText(platform: Platform, channel: 'whatsapp' | 'sms', t: any): void {
  const number = telNumber(t.MobileNumber, t.CountryCode);
  if (channel === 'sms') {
    // iOS wants '&body=' before the number's query string, Android/others use '?body='.
    window.open('sms:' + number + (platform.is('ios') ? '&' : '?') + 'body=' + encodeURIComponent(t.Sms), '_system');
    return;
  }
  const query = 'phone=' + number.replace('+', '') + '&text=' + encodeURIComponent(t.WhatsApp);
  const phone = platform.is('android') || platform.is('ios');
  window.open((phone ? 'whatsapp://send?' : 'https://web.whatsapp.com/send?') + query, '_system');
}
