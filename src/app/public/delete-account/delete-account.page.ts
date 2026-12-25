import { Component } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from 'src/environments/environment';
import { COUNTRY_CODES } from 'src/app/shared/country-codes';
import { normalizePhone, phoneError } from 'src/app/shared/phone-rules';
import { formatInstant } from 'src/app/shared/time';
import { FormPage, NO_SERVER } from '../auth-ui/form-page';

// Public page: a doctor asks for their account to be deleted, the admin approves it in VacAdmin.
// Google Play needs this address. Spec: DOCTOR_SIGNUP_DELETE_SPEC.md section 4.
@Component({
  selector: 'app-delete-account',
  templateUrl: './delete-account.page.html'
})
export class DeleteAccountPage extends FormPage {
  f: { [k: string]: string } = { mobile: '', password: '' };
  cc = '92';
  countries = COUNTRY_CODES;
  show = false;
  sent = false;
  kept = false;
  who = '';
  due = '';

  constructor(private http: HttpClient) { super(); }

  protected check(): { [k: string]: string } {
    const e: { [k: string]: string } = {};
    if (!this.f.mobile.trim()) { e.mobile = 'Enter your mobile number.'; } else {
      const m = phoneError(this.cc, this.f.mobile);
      if (m) { e.mobile = m; }
    }
    if (!this.f.password) { e.password = 'Enter your password.'; }
    return e;
  }

  private post(action: string) {
    return this.http.post<any>(environment.BASE_URL + 'doctor-deletion/' + action, {
      CountryCode: this.cc, MobileNumber: normalizePhone(this.cc, this.f.mobile), Password: this.f.password
    });
  }

  send() {
    if (!this.ready()) { return; }
    this.busy = true;
    this.post('request').subscribe(res => {
      this.busy = false;
      if (!res.IsSuccess) { this.alert = res.Message || NO_SERVER; return; }
      const r = res.ResponseData;
      this.who = r.Name + ', ' + (r.CountryCode === '92' ? '0' : '+' + r.CountryCode + ' ') + r.MobileNumber;
      this.due = formatInstant(r.DueAt, 'd MMMM yyyy');
      this.sent = true;
    }, () => { this.busy = false; this.alert = NO_SERVER; });
  }

  keep() {
    if (this.busy) { return; }
    this.busy = true;
    this.alert = '';
    this.post('cancel').subscribe(res => {
      this.busy = false;
      if (!res.IsSuccess) { this.alert = res.Message || NO_SERVER; return; }
      this.sent = false;
      this.kept = true;
      this.f.password = '';
    }, () => { this.busy = false; this.alert = NO_SERVER; });
  }
}
