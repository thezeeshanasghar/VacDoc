import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Storage } from '@ionic/storage';
import { environment } from 'src/environments/environment';
import { SignupService } from 'src/app/services/signup.service';
import { LoginService } from 'src/app/services/login.service';
import { AuthSession } from 'src/app/services/auth-session';
import { COUNTRY_CODES } from 'src/app/shared/country-codes';
import { normalizePhone, phoneError } from 'src/app/shared/phone-rules';
import { FormPage, NO_SERVER } from '../../auth-ui/form-page';

// Doctor sign-up, step 1 of 2. Spec: DOCTOR_SIGNUP_DELETE_SPEC.md section 2.
@Component({
  selector: 'app-step1',
  templateUrl: './step1.page.html',
  styleUrls: ['./step1.page.scss'],
})
export class Step1Page extends FormPage implements OnInit {
  f: { [k: string]: string } = { name: '', mobile: '', email: '', password: '' };
  cc = '92';
  countries = COUNTRY_CODES;
  show = false;
  // Refused by the server: kept until that value changes.
  private usedMobile = '';
  private usedEmail = '';

  constructor(
    private router: Router,
    private route: ActivatedRoute,
    private storage: Storage,
    private signupService: SignupService,
    private loginService: LoginService
  ) { super(); }

  ngOnInit() {
    // VC Doctor opens this page with ?app=1, so the last step can send the doctor back to the app.
    if (this.route.snapshot.queryParamMap.get('app') === '1') {
      try { sessionStorage.setItem('vfFromApp', '1'); } catch (e) { }
    }
  }

  private mobileKey(): string { return this.cc + ':' + normalizePhone(this.cc, this.f.mobile); }
  get taken(): boolean { return !!this.usedMobile && this.usedMobile === this.mobileKey(); }

  protected check(): { [k: string]: string } {
    const e: { [k: string]: string } = {};
    const name = this.f.name.trim();
    if (!name) {
      e.name = 'Enter your full name.';
    } else if (name.length < 2 || !/^[\u0041-\u005A\u0061-\u007A\u00C0-\u024F\u0600-\u06FF\u0750-\u077F .'’-]+$/.test(name)) {
      e.name = 'Use letters only. Dots, hyphens and apostrophes are fine.';
    }
    if (!this.f.mobile.trim()) {
      e.mobile = 'Enter your mobile number.';
    } else {
      const m = phoneError(this.cc, this.f.mobile);
      if (m) {
        e.mobile = this.cc === '92' ? 'Enter 10 digits starting with 3, e.g. 300 1234567.' : m;
      } else if (this.taken) {
        e.mobile = 'This number already has an account.';
      }
    }
    const email = this.f.email.trim();
    if (!email) {
      e.email = 'Enter your email.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(email)) {
      e.email = 'Enter a full email, e.g. name@gmail.com.';
    } else if (this.usedEmail === email.toLowerCase()) {
      e.email = 'This email already has an account. Use another email or sign in.';
    }
    if (!this.f.password) {
      e.password = 'Create a password.';
    } else if (this.f.password.length < 8) {
      e.password = 'Use at least 8 characters.';
    }
    return e;
  }

  submit() {
    if (!this.ready()) { return; }
    this.busy = true;
    const mobile = normalizePhone(this.cc, this.f.mobile);
    this.signupService.personalData = {
      DisplayName: this.f.name.trim().replace(/\s+/g, ' '), Email: this.f.email.trim(),
      CountryCode: this.cc, MobileNumber: mobile, Password: this.f.password
    };
    this.signupService.addDoctor().subscribe(
      res => {
        if (res.IsSuccess) { this.signIn(mobile); return; }
        this.busy = false;
        const msg = res.Message || '';
        if (/already/i.test(msg)) {
          if (/phone/i.test(msg)) { this.usedMobile = this.mobileKey(); }
          if (/email/i.test(msg)) { this.usedEmail = this.f.email.trim().toLowerCase(); }
          this.err = this.check();
          this.focus(this.err.mobile ? 'mobile' : 'email');
        } else {
          this.alert = msg || NO_SERVER;
        }
      },
      () => { this.busy = false; this.alert = NO_SERVER; }
    );
  }

  // The account exists from here on, so any failure sends the doctor to sign in, with a reason.
  private signIn(mobile: string) {
    const failed = () => {
      this.busy = false;
      this.usedMobile = this.mobileKey();
      this.alert = 'Your account is ready, but we could not sign you in. Tap "Sign in" below and use your mobile number and password.';
    };
    this.loginService.checkAuth({
      MobileNumber: mobile, Password: this.f.password, CountryCode: this.cc, UserType: 'DOCTOR'
    }).subscribe(async res => {
      if (!res.IsSuccess) { failed(); return; }
      try {
        const u = res.ResponseData;
        await this.storage.set(environment.USER, u);
        await this.storage.set(environment.DOCTOR_Id, u.DoctorId);
        await this.storage.set(environment.USER_Id, u.Id);
        await this.storage.set(environment.SECURITY_STAMP, u.SecurityStamp);
        await AuthSession.set(this.storage, u.Token);
        this.loginService.changeState(true);
        const profile: any = await this.loginService.getDoctorProfile(u.Id).toPromise();
        if (profile && profile.IsSuccess) { await this.storage.set(environment.DOCTOR, profile.ResponseData); }
      } catch (e) { /* the next page reads what it needs from storage; the profile is fetched again on the dashboard */ }
      this.busy = false;
      this.router.navigate(['/signup/clinic'], { replaceUrl: true });
    }, failed);
  }
}
