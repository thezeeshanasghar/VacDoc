import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { Storage } from '@ionic/storage';
import { environment } from 'src/environments/environment';
import { ClinicService } from 'src/app/services/clinic.service';
import { FormPage, NO_SERVER } from '../../auth-ui/form-page';

// Doctor sign-up, step 2 of 2: a doctor with no clinic can't reach anything else (members.page.ts).
// Later clinics use members/doctor/clinic/add. Spec: DOCTOR_SIGNUP_DELETE_SPEC.md section 3.
@Component({
  selector: 'app-first-clinic',
  templateUrl: './first-clinic.page.html'
})
export class FirstClinicPage extends FormPage implements OnInit {
  f: { [k: string]: string } = { name: '', phone: '', address: '', fee: '', reg: '' };
  done = false;
  fromApp = false;
  private doctorId: any;

  constructor(private router: Router, private storage: Storage, private clinicService: ClinicService) { super(); }

  async ngOnInit() {
    try { this.fromApp = sessionStorage.getItem('vfFromApp') === '1'; } catch (e) { }
    this.doctorId = await this.storage.get(environment.DOCTOR_Id);
    if (!this.doctorId) { this.router.navigate(['/login'], { replaceUrl: true }); return; }
    // Back button or an old link after the clinic was made: don't make a second "first" clinic.
    this.clinicService.getClinics(this.doctorId).subscribe(res => {
      if (res && res.IsSuccess && res.ResponseData && res.ResponseData.length > 0 && !this.done) { this.dashboard(); }
    }, () => { });
  }

  protected check(): { [k: string]: string } {
    const e: { [k: string]: string } = {};
    const phone = this.f.phone.trim();
    if (!this.f.name.trim()) { e.name = 'Enter the clinic name.'; }
    if (!/^[+0-9][0-9 ]*$/.test(phone) || phone.replace(/\D/g, '').length < 10) { e.phone = 'Enter at least 10 digits, numbers only.'; }
    if (!this.f.address.trim()) { e.address = 'Enter the address.'; }
    if (!/^(0|[1-9][0-9]*)$/.test(this.f.fee.trim())) { e.fee = 'Enter the fee in whole rupees, 0 or more.'; }
    return e;
  }

  submit() {
    if (!this.ready()) { return; }
    this.busy = true;
    // Same payload as members/doctor/clinic/add, including its fixed map point.
    this.clinicService.addClinic({
      DoctorId: this.doctorId, Name: this.f.name.trim(), PhoneNumber: this.f.phone.trim(), Address: this.f.address.trim(),
      ConsultationFee: this.f.fee.trim(), RegNo: this.f.reg.trim(), MonogramImage: '', Lat: 33.63207, Long: 72.935488,
      IsOnline: false, childrenCount: 0
    }).subscribe(
      res => {
        this.busy = false;
        if (res.IsSuccess) { this.done = true; } else { this.alert = res.Message || NO_SERVER; }
      },
      () => { this.busy = false; this.alert = NO_SERVER; }
    );
  }

  // Reload so the menu is built with the new clinic.
  dashboard() {
    this.router.navigate(['/members/dashboard'], { replaceUrl: true }).then(() => window.location.reload());
  }
}
