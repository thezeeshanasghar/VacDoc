import { Component, OnInit } from "@angular/core";
import { LoadingController, AlertController } from "@ionic/angular";
import { ToastService } from "src/app/shared/toast.service";
import { environment } from "src/environments/environment";
import { Storage } from "@ionic/storage";
import { FollowupService } from "src/app/services/followup.service";
import { AndroidPermissions } from "@ionic-native/android-permissions/ngx";
import { Platform } from '@ionic/angular';
import { DoctorService } from 'src/app/services/doctor.service';
import { ClinicService } from "src/app/services/clinic.service";
import { PaService } from "src/app/services/pa.service";
import { Downloader, DownloadRequest, NotificationVisibility } from '@ionic-native/downloader/ngx';
import { AuthSession } from 'src/app/services/auth-session';
import { today, dayOf, parseDay, dayFromPicker, nowInstant } from 'src/app/shared/time';
import { sentToday, confirmIfSentToday, telNumber, openDialer, openReadyText } from '../alert-send';
@Component({
  selector: "app-follow-up",
  templateUrl: "./follow-up.page.html",
  styleUrls: ["./follow-up.page.scss"],
  providers: [AndroidPermissions]
})
export class FollowUpPage implements OnInit {
  doctorId: any;
  followUpChild: any[] = []; // Initialize as an empty array
  numOfDays: number = 0;
  clinicId: any;
  selectedDate: string = today();
  formattedDate: string;
  Childs: any;
  usertype: any;
  clinics: any;
  allClinicIds: number[] = [];

  // Clinic filter: default 'all' = merged across every accessible clinic.
  allChilds: any[] = [];
  selectedClinicId: number | 'all' = 'all';
  clinicPickerOpen = false;
  clinicPickerSearch = '';
  // Doctor's name for the message sign-off.
  displayName = '';
  // Call button: doctors always; PAs need CallPatient.
  canCall = true;
  // Per-channel stamps on a follow-up row: AlertSentAt = WhatsApp.
  private readonly STAMPS = ['AlertSentAt', 'EmailSentAt', 'SmsSentAt', 'CallAt'];

  private readonly API_VACCINE = `${environment.BASE_URL}`;
  constructor(
    public loadingController: LoadingController,
    private followupService: FollowupService,
    private toastService: ToastService,
    private storage: Storage,
    public platform: Platform,
    private downloader: Downloader,
    public clinicService: ClinicService,
    private paService: PaService,
    private alertCtrl: AlertController,
    private doctorService: DoctorService,
  ) { }

  async ngOnInit() {
    this.storage.get(environment.CLINIC_Id).then(clinicId => {
      this.clinicId = clinicId;
    });
    this.usertype = await this.storage.get(environment.USER);
    if (this.usertype && this.usertype.UserType === 'PA') {
      this.canCall = false;
      this.paService.getPaPermissions(Number(this.usertype.PAId)).subscribe(perm => {
        this.canCall = (perm && perm.CallPatient) || false;
      });
    }
    this.doctorId = await this.storage.get(environment.DOCTOR_Id);
    this.doctorService.getDoctorProfile(Number(this.doctorId)).subscribe(res => {
      if (res.IsSuccess && res.ResponseData) this.displayName = res.ResponseData.DisplayName || '';
    });
    this.formattedDate = this.formatDateToString(this.selectedDate);
    await this.loadClinics();
  }

  async loadClinics() {
    const loading = await this.loadingController.create({ message: 'Loading clinics...' });
    await loading.present();

    const isPA = this.usertype && this.usertype.UserType === 'PA';
    const clinics$ = isPA
      ? this.paService.getPaClinics(Number(this.usertype.PAId))
      : this.clinicService.getClinics(Number(this.doctorId));

    clinics$.subscribe({
      next: (response) => {
        loading.dismiss();
        if (response.IsSuccess) {
          this.clinics = response.ResponseData;
          this.allClinicIds = this.clinics.map(c => c.Id);
          if (this.allClinicIds.length > 0) {
            this.getAllClinicsFollowups();
          }
        } else {
          this.toastService.create(response.Message, 'danger');
        }
      },
      error: () => {
        loading.dismiss();
        this.toastService.create('Failed to load clinics', 'danger');
      },
    });
  }

  async getAllClinicsFollowups() {
    if (!this.allClinicIds || this.allClinicIds.length === 0) return;

    const loading = await this.loadingController.create({ message: 'Loading follow-ups...' });
    await loading.present();

    const isPA = this.usertype && this.usertype.UserType === 'PA';
    const paId = isPA ? Number(this.usertype.PAId) : undefined;
    const doctorId = isPA ? undefined : Number(this.doctorId);

    try {
      const requests = this.allClinicIds.map(clinicId =>
        this.followupService.getFollowupsForClinic(clinicId, this.numOfDays, this.formattedDate, paId, doctorId)
      );
      const { forkJoin } = await import('rxjs');

      forkJoin(requests).subscribe(
        (responses: any[]) => {
          let allChildren = [];
          responses.forEach((res, i) => {
            if (res.IsSuccess && res.ResponseData) {
              const clinicId = this.allClinicIds[i];
              res.ResponseData.forEach((item: any) => item._sourceClinicId = clinicId);
              allChildren = allChildren.concat(res.ResponseData);
            }
          });
          this.allChilds = allChildren;
          this.applyClinicFilter();
          loading.dismiss();
        },
        () => {
          loading.dismiss();
          this.toastService.create('Error loading follow-up alerts', 'danger');
        }
      );
    } catch (error) {
      loading.dismiss();
      this.toastService.create('Error loading follow-up alerts', 'danger');
    }
  }

  // ---------- clinic filter ----------
  applyClinicFilter() {
    this.followUpChild = this.selectedClinicId === 'all'
      ? this.allChilds
      : this.allChilds.filter(c => c._sourceClinicId === this.selectedClinicId);
  }

  get filteredPickerClinics() {
    const search = (this.clinicPickerSearch || '').trim().toLowerCase();
    const all = [{ Id: 'all', Name: 'All Clinics' }, ...(this.clinics || [])];
    if (!search) return all;
    return all.filter(c => c.Name.toLowerCase().includes(search));
  }

  get selectedClinicName(): string {
    if (this.selectedClinicId === 'all') return 'All Clinics';
    const match = (this.clinics || []).find(c => c.Id === this.selectedClinicId);
    return match ? match.Name : 'All Clinics';
  }

  openClinicPicker() {
    this.clinicPickerSearch = '';
    this.clinicPickerOpen = true;
  }

  closeClinicPicker() {
    this.clinicPickerOpen = false;
  }

  selectClinic(id: number | 'all') {
    this.selectedClinicId = id;
    this.applyClinicFilter();
    this.closeClinicPicker();
  }

  async sendemails() {
    const loading = await this.loadingController.create({
      message: "sending follow up emails"
    });
    await loading.present();
    await this.followupService.sendEmailToAll(this.numOfDays, this.clinicId).subscribe(
      res => {
        if (res.IsSuccess) {
          loading.dismiss();
          this.toastService.create("Follow up emails sent successfull", "success");
          // The server stamped EmailSentAt on every follow-up it emailed; reload to show the ticks.
          this.getAllClinicsFollowups();
        } else {
          loading.dismiss();
          this.toastService.create(res.Message, "danger");
        }
      },
      err => {
        loading.dismiss();
        this.toastService.create(err, "danger");
      }
    );
  }

  downloadcsv() {
    let query = '';
    this.followUpChild.map((x) => x.ChildId).forEach((ChildId) => {
      if (ChildId) {
        query += 'arr[]=' + ChildId + '&';
      }
    });
  
    const url = `${this.API_VACCINE}FollowUp/export-followups-csv?${query}`;
    if (this.platform.is('desktop') || this.platform.is('mobileweb')) {
      window.open(AuthSession.withToken(url), '_blank');
    } else {
      const request: DownloadRequest = {
        uri: AuthSession.withToken(url),
        title: 'Child Alerts CSV',
        description: 'Downloading follow-up alerts CSV',
        mimeType: 'text/csv',
        visibleInDownloadsUi: true,
        notificationVisibility: NotificationVisibility.VisibleNotifyCompleted,
        destinationInExternalFilesDir: {
          dirType: 'Downloads',
          subPath: 'Child Alerts.csv',
        },
      };
  
      this.downloader
        .download(request)
        .then((location: string) => {
          console.log('File downloaded at:', location);
          this.toastService.create('File downloaded successfully', 'success');
        })
        .catch((error: any) => {
          console.error('Download failed:', error);
          this.toastService.create('Failed to download file', 'danger');
        });
    }
  }

  formatDateToString(date: string | Date): string {
    return parseDay(date instanceof Date ? dayFromPicker(date) : date);
  }

  onDateChange(event: any) {
    this.selectedDate = dayFromPicker(event.value);
    console.log('Selected Date:', this.selectedDate);
    this.getFollowups(this.selectedDate);
  }

  async openDatePicker() {
    const dateTimeElement = document.querySelector('ion-datetime');
    await dateTimeElement.open();
  }

  async sendemail(child: any) {
    const row = child[0];
    const go = await confirmIfSentToday(this.alertCtrl, this.followupService.getFollowupAlertStatus(row.Id),
      row, this.STAMPS, 'EmailSentAt', 'email', row.Child ? row.Child.Name : '');
    if (!go) return;
    const loading = await this.loadingController.create({
      message: "sending email"
    });
    await loading.present();
    await this.followupService.sendFollowupMails(child[0].ChildId).subscribe(
      res => {
        if (res.IsSuccess) {
          loading.dismiss();
          row.EmailSentAt = nowInstant();
          this.toastService.create("email sent successfully", "success");
        } else {
          loading.dismiss();
          this.toastService.create(res.Message, "danger");
        }
      },
      err => {
        loading.dismiss();
        this.toastService.create(err, "danger");
      }
    );
  }

  getFollowups(date: string) {
    this.formattedDate = this.formatDateToString(date);
    this.getAllClinicsFollowups();
  }

  // Doctor 1's patients are Vaccine.pk clients: the API writes their reminder, app first (ALERT_APP_LINK_SPEC.md v2).
  private get isVaccinePk(): boolean {
    return Number(this.doctorId) === 1;
  }

  private sendReadyText(child: any, channel: 'whatsapp' | 'sms') {
    this.followupService.getFollowupAlertText(child.Id).subscribe(
      (res) => {
        if (!res || !res.IsSuccess || !res.ResponseData) {
          this.toastService.create((res && res.Message) || 'Could not prepare the message.', 'danger');
          return;
        }
        openReadyText(this.platform, channel, res.ResponseData);
        this.followupService.markFollowupAlertSent(child.Id, channel).subscribe(
          () => { child[channel === 'sms' ? 'SmsSentAt' : 'AlertSentAt'] = nowInstant(); },
          (err) => console.error('Error marking follow-up alert sent:', err)
        );
      },
      () => this.toastService.create('Could not prepare the message. Please try again.', 'danger')
    );
  }

  // Magic link: signs the parent in and opens the child's follow-up page. Plain login link if the API sent no token.
  private recordLink(child: any): string {
    const site = 'https://client.vaccinationcentre.com';
    return child.LinkToken ? `${site}/child/followup/${child.ChildId}?t=${encodeURIComponent(child.LinkToken)}` : site;
  }

  // Same message body as openWhatsApp, delivered via the phone's own Messages app
  // instead of WhatsApp — user still taps Send there, so any reply lands in the
  // doctor's native Messages app where they can see it.
  async openSms(mobileNumber: string, childName: string, nextVisitDate: string, child: any) {
    if (mobileNumber.trim() === '') {
      alert('Invalid mobile number. Please provide a valid number.');
      return;
    }
    const go = await confirmIfSentToday(this.alertCtrl, this.followupService.getFollowupAlertStatus(child.Id),
      child, this.STAMPS, 'SmsSentAt', 'sms', childName);
    if (!go) return;
    if (this.isVaccinePk) { this.sendReadyText(child, 'sms'); return; }
    const countryCode = child.Child.User.CountryCode ? child.Child.User.CountryCode : '+92';
    const cleanedMobile = mobileNumber.replace(/^0+/, '');
    const formattedPatientNumber = countryCode + cleanedMobile;

    const password = child.Child.User.Password ? child.Child.User.Password : '******';
    const message =
      `Reminder: Follow-up visit for ${childName} is scheduled on ${nextVisitDate}.\n` +
      `Please confirm your appointment.\n` +
      `View your child's record: ${this.recordLink(child)}\nID: ${mobileNumber}\nPassword: ${password}\n` +
      `Thanks${this.displayName ? ', ' + this.displayName : ''}`;

    const separator = this.platform.is('ios') ? '&' : '?';
    const smsUrl = `sms:${formattedPatientNumber}${separator}body=${encodeURIComponent(message)}`;
    window.open(smsUrl, '_system');

    // Fire-and-forget: persist "sent" so the tick survives reload/logout-login.
    this.followupService.markFollowupAlertSent(child.Id, 'sms').subscribe(
      () => { child.SmsSentAt = nowInstant(); },
      (err) => console.error('Error marking follow-up alert sent:', err)
    );
  }

  async openWhatsApp(mobileNumber: string, childName: string, nextVisitDate: string, child: any) {
  console.log('Child Name:', childName);
  console.log('Next Visit Date:', nextVisitDate);
  if (mobileNumber.trim() === '') {
    alert('Invalid mobile number. Please provide a valid number.');
    return;
  }
  const go = await confirmIfSentToday(this.alertCtrl, this.followupService.getFollowupAlertStatus(child.Id),
    child, this.STAMPS, 'AlertSentAt', 'whatsapp', childName);
  if (!go) return;
  if (this.isVaccinePk) { this.sendReadyText(child, 'whatsapp'); return; }
  // Get dynamic country code, fallback to '+92' if not present
  const countryCode = child.Child.User.CountryCode ? child.Child.User.CountryCode : '+92';
  // Remove any leading zero from the mobile number
  const cleanedMobile = mobileNumber.replace(/^0+/, '');
  const formattedPatientNumber = countryCode + cleanedMobile;

  // const userName = child.Child.User?.MobileNumber ? child.Child.User.MobileNumber : '';
  const password = child.Child.User.Password ? child.Child.User.Password : '******';
  const message = encodeURIComponent(
    `Reminder: Follow-up visit for ${childName} is scheduled on ${nextVisitDate}.\n` +
    `Please confirm your appointment.\n` +
    `View your child's record: ${this.recordLink(child)}\nID: ${mobileNumber}\nPassword: ${password}\n` +
    `Thanks${this.displayName ? ', ' + this.displayName : ''}`
  );

  let whatsappUrl: string;
  if (this.platform.is('android') || this.platform.is('ios')) {
    whatsappUrl = `whatsapp://send?phone=${formattedPatientNumber}&text=${message}`;
  } else {
    whatsappUrl = `https://web.whatsapp.com/send?phone=${formattedPatientNumber}&text=${message}`;
  }
  window.open(whatsappUrl, '_system');

  // Fire-and-forget: persist "sent" so the tick survives reload/logout-login.
  this.followupService.markFollowupAlertSent(child.Id, 'whatsapp').subscribe(
    () => { child.AlertSentAt = nowInstant(); },
    (err) => console.error('Error marking follow-up alert sent:', err)
  );
}

  // Tick only shows for today's send (PKT calendar day) — reappears as unsent once
  // the date rolls over, even though AlertSentAt itself is never cleared server-side.
  isAlertSentToday(child: any): boolean {
    if (!child.AlertSentAt) return false;
    return dayOf(child.AlertSentAt) === today();
  }

  // Template tick for any channel stamp (EmailSentAt, SmsSentAt, CallAt).
  isSentToday(stamp: any): boolean {
    return sentToday(stamp);
  }

  // Call button: opens the dialer and stamps CallAt (pressed, not connected).
  async callParent(child: any) {
    const user = child.Child && child.Child.User;
    if (!user || !user.MobileNumber) return;
    const go = await confirmIfSentToday(this.alertCtrl, this.followupService.getFollowupAlertStatus(child.Id),
      child, this.STAMPS, 'CallAt', 'call', child.Child.Name);
    if (!go) return;
    openDialer(telNumber(user.MobileNumber, user.CountryCode));
    this.followupService.markFollowupAlertSent(child.Id, 'call').subscribe(
      () => { child.CallAt = nowInstant(); },
      (err) => console.error('Error marking call:', err)
    );
  }
}
