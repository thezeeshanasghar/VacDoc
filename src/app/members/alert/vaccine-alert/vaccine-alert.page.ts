import { Component, OnInit } from "@angular/core";
import { LoadingController, AlertController } from "@ionic/angular";
import { AlertService } from "src/app/services/alert.service";
import { ToastService } from "src/app/shared/toast.service";
import { Storage } from "@ionic/storage";
import { environment } from "src/environments/environment";
import { AndroidPermissions } from "@ionic-native/android-permissions/ngx";
import { CallNumber } from '@ionic-native/call-number/ngx';
import { TitleCasePipe } from '@angular/common';
import { SMS } from '@ionic-native/sms/ngx';
import { Downloader, DownloadRequest, NotificationVisibility } from '@ionic-native/downloader/ngx';
import { Platform } from '@ionic/angular';
import { DoctorService } from "src/app/services/doctor.service";
import { VaccineService } from 'src/app/services/vaccine.service'; 
import { ClinicService } from "src/app/services/clinic.service";
import { PaService } from "src/app/services/pa.service";
import { AuthSession } from 'src/app/services/auth-session';
import { today, dayOf, parseDay, dayFromPicker, nowInstant } from 'src/app/shared/time';
import { sentToday, confirmIfSentToday, telNumber, openDialer, openReadyText } from '../alert-send';

@Component({
  selector: "app-vaccine-alert",
  templateUrl: "./vaccine-alert.page.html",
  styleUrls: ["./vaccine-alert.page.scss"],
  providers: [AndroidPermissions]
})
export class VaccineAlertPage implements OnInit {
  doctorId: any;
  clinicId: any;
  SMSKey: any;
  displayName: any;
  clinicName: any;
  clinicPhoneNumber: any;
  formattedDate: string;
  Childs: any;
  private readonly API_VACCINE = `${environment.BASE_URL}`;
  Messages = [];
  numOfDays: number = 0;
  selectedDate: string = today();
  usertype: any;
  clinics: any;
  allClinicIds: number[] = [];
  canSendEmail = true;
  canDownloadCsv = true;
  canWhatsApp = true;
  canSms = true;
  canCall = true;
  // Per-channel stamps on a vaccine alert row (a Schedule): AlertSentAt = WhatsApp.
  private readonly STAMPS = ['AlertSentAt', 'EmailSentAt', 'SmsSentAt', 'CallAt'];

  // Clinic filter: default 'all' = today's existing merged-across-clinics behaviour.
  allChilds: any[] = [];
  selectedClinicId: number | 'all' = 'all';
  clinicPickerOpen = false;
  clinicPickerSearch = '';

  constructor(
    public loadingController: LoadingController,
    private alertService: AlertService,
    private doctorService: DoctorService,
    private toastService: ToastService,
    private storage: Storage,
    private androidPermissions: AndroidPermissions,
    private callNumber: CallNumber,
    private alertCtrl: AlertController,
    private titlecasePipe: TitleCasePipe,
    private sms: SMS,
    private downloader: Downloader,
    public platform: Platform,
    private vaccineService: VaccineService,
    public clinicService: ClinicService,
    private paService: PaService
  ) {}

  async ngOnInit() {
    await this.storage.get(environment.DOCTOR_Id).then(val => {
      this.doctorId = val;
    });
    this.usertype = await this.storage.get(environment.USER);
    if (this.usertype && this.usertype.UserType === 'PA') {
      this.paService.getPaPermissions(Number(this.usertype.PAId)).subscribe(perm => {
        this.canSendEmail   = (perm && perm.SendBulkEmail)    || false;
        this.canDownloadCsv = (perm && perm.DownloadAlertCsv) || false;
        this.canWhatsApp    = (perm && perm.OpenWhatsApp)     || false;
        this.canSms         = (perm && perm.OpenSms)          || false;
        this.canCall        = (perm && perm.CallPatient)      || false;
      });
    }
    await this.storage.get(environment.CLINIC_Id).then(clinicId => {
      this.clinicId = clinicId;
    });
    await this.storage.get(environment.SMS).then(val => {
      this.SMSKey = val;
    });
    this.storage.get(environment.MESSAGES).then(messages => { messages == null ? '' : this.Messages = messages });
    
    // Initialize formatted date before loading clinics
    this.formattedDate = this.formatDateToString(this.selectedDate);
    
    await this.getdoctor();
    await this.loadClinics();
  }

  async getdoctor() {
    const doctorId = localStorage.getItem('docid');
    await this.doctorService.getDoctorProfile(this.doctorId).subscribe(
      res => {
        if (res.IsSuccess) {
          const doctorData = res.ResponseData;
          // console.log("Doctor Data is ", res.ResponseData);
          // console.log('Doctor ID:', doctorData.Id);
          // console.log('Doctor Name:', doctorData.DisplayName);
          // console.log('Doctor Email:', doctorData.Email);
          // console.log('Doctor Phone:', doctorData.Phone);
          // console.log('Doctor Specialization:', doctorData.Specialization);
          // console.log('Doctor Address:', doctorData.Address);
          this.displayName = doctorData.DisplayName;
          if (doctorData.Clinics && doctorData.Clinics.length > 0) {
            doctorData.Clinics.forEach((clinic, index) => {
              // console.log(`Clinic ${index + 1} Data:`);
              // console.log('Clinic ID:', clinic.Id);
              // console.log('Clinic Name:', clinic.Name);
              // console.log('Clinic Address:', clinic.Address);
              // console.log('Clinic Phone:', clinic.PhoneNumber);
              // console.log('Clinic Email:', clinic.Email);
              if (clinic.Staff && clinic.Staff.length > 0) {
                // console.log(`Clinic ${index + 1} Staff:`);
                clinic.Staff.forEach((staff, staffIndex) => {
                  // console.log(`Staff Member ${staffIndex + 1}:`, staff.Name);
                });
              }
              // console.log('-------------------'); 
            });
            this.clinicName = doctorData.Clinics[0].Name;
            this.clinicPhoneNumber = doctorData.Clinics[0].PhoneNumber;
          } else {
            // console.log('No clinic data available');
          }
        } else {
          // console.log("Failed to get doctor data");
        }
      },
      err => {
        console.error('Error fetching doctor data:', err);
        this.toastService.create(err, "danger");
      }
    );
  }

   async loadClinics() {
    try {
      const loading = await this.loadingController.create({
        message: 'Loading clinics...',
      });
      await loading.present();
      if (this.usertype.UserType === 'DOCTOR') {
        this.clinicService.getClinics(Number(this.doctorId)).subscribe({
          next: (response) => {
            loading.dismiss();
            if (response.IsSuccess) {
              this.clinics = response.ResponseData;
              console.log('Doctor Clinics:', this.clinics);
              
              // Store all clinic IDs for fetching alerts
              this.allClinicIds = this.clinics.map(clinic => clinic.Id);
              console.log('All Clinic IDs for Doctor:', this.allClinicIds);
              
              // Fetch alerts from ALL clinics for doctors
              if (this.allClinicIds.length > 0) {
                this.getAllClinicsAlerts(this.numOfDays, this.formattedDate);
              }
            } else {
              this.toastService.create(response.Message, 'danger');
            }
          },
          error: (error) => {
            loading.dismiss();
            console.error('Error fetching clinics:', error);
            this.toastService.create('Failed to load clinics', 'danger');
          },
        });
      } else if (this.usertype.UserType === 'PA') {
        this.paService.getPaClinics(Number(this.usertype.PAId)).subscribe({
          next: (response) => {
            loading.dismiss();
            if (response.IsSuccess) {
              this.clinics = response.ResponseData;
              console.log('PA Clinics:', this.clinics);
              
              // Store all clinic IDs for fetching alerts
              this.allClinicIds = this.clinics.map(clinic => clinic.Id);
              console.log('All Clinic IDs for PA:', this.allClinicIds);
              
              // Fetch alerts from ALL clinics for PAs
              if (this.allClinicIds.length > 0) {
                this.getAllClinicsAlerts(this.numOfDays, this.formattedDate);
              }
            } else {
              this.toastService.create(response.Message, 'danger');
            }
          },
          error: (error) => {
            loading.dismiss();
            console.error('Error fetching PA clinics:', error);
            this.toastService.create('Failed to load clinics', 'danger');
          },
        });
      }
    } catch (error) {
      console.error('Error in loadClinics:', error);
      this.toastService.create('An unexpected error occurred', 'danger');
    }
  }


  async getChlid(numOfDays: number, formattedDate: string) {
    this.numOfDays = numOfDays;
    this.formattedDate = formattedDate;
    const loading = await this.loadingController.create({
      message: "Loading"
    });
    await loading.present();
    await this.alertService.getChild(this.formattedDate, this.numOfDays, this.clinicId).subscribe(
      res => {
        if (res.IsSuccess) {
          this.Childs = "";
          this.Childs = res.ResponseData;
          loading.dismiss();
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

  // New method to fetch alerts from all clinics
  async getAllClinicsAlerts(numOfDays: number, formattedDate: string) {
    this.numOfDays = numOfDays;
    this.formattedDate = formattedDate;
    
    if (!this.allClinicIds || this.allClinicIds.length === 0) {
      this.toastService.create("No clinics available", "danger");
      return;
    }

    const loading = await this.loadingController.create({
      message: "Loading alerts from all clinics..."
    });
    await loading.present();

    try {
      const isPA = this.usertype && this.usertype.UserType === 'PA';
      const paId = isPA ? Number(this.usertype.PAId) : undefined;
      const doctorId = isPA ? undefined : Number(this.doctorId);

      // Create an array of observables for all clinic requests
      const requests = this.allClinicIds.map(clinicId =>
        this.alertService.getChild(this.formattedDate, this.numOfDays, clinicId.toString(), paId, doctorId)
      );

      // Use forkJoin to wait for all requests to complete
      const { forkJoin } = await import('rxjs');

      forkJoin(requests).subscribe(
        (responses: any[]) => {
          // Combine all successful responses, tagging each alert with the clinic ID
          // its request was scoped to (needed for the client-side clinic filter, since
          // forkJoin merges everything into one flat array).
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
          console.log(`Loaded ${allChildren.length} alerts from ${this.allClinicIds.length} clinics`);
        },
        err => {
          loading.dismiss();
          this.toastService.create("Error loading alerts", "danger");
          console.error("Error fetching alerts:", err);
        }
      );
    } catch (error) {
      loading.dismiss();
      this.toastService.create("Error loading alerts", "danger");
      console.error("Error in getAllClinicsAlerts:", error);
    }
  }

  // ---------- clinic filter ----------
  applyClinicFilter() {
    this.Childs = this.selectedClinicId === 'all'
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
      message: "sending emails"
    });
    await loading.present();
    
    // Send emails for all clinics
    try {
      const { forkJoin } = await import('rxjs');
      const emailRequests = this.allClinicIds.map(clinicId =>
        this.alertService.sendEmailToAll(this.numOfDays, clinicId, this.formattedDate)
      );
      
      forkJoin(emailRequests).subscribe(
        (responses: any[]) => {
          loading.dismiss();
          const successCount = responses.filter(res => res.IsSuccess).length;
          if (successCount > 0) {
            this.toastService.create(`Emails sent successfully to ${successCount} clinic(s)`, "success");
            // The server stamped EmailSentAt on every row it emailed; reload to show the ticks.
            this.getAllClinicsAlerts(this.numOfDays, this.formattedDate);
          } else {
            this.toastService.create("Failed to send emails", "danger");
          }
        },
        err => {
          loading.dismiss();
          this.toastService.create(err, "danger");
        }
      );
    } catch (error) {
      loading.dismiss();
      this.toastService.create("Error sending emails", "danger");
    }
  }

  async sendemail(child: any) {
    const row = child[0];
    const go = await confirmIfSentToday(this.alertCtrl, this.vaccineService.getAlertStatus(row.Id),
      row, this.STAMPS, 'EmailSentAt', 'email', row.Child ? row.Child.Name : '');
    if (!go) return;
    const loading = await this.loadingController.create({
      message: "sending email"
    });
    await loading.present();
    await this.alertService.sendEmailSingle(child[0].ChildId, this.formattedDate, this.numOfDays).subscribe(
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

  downloadcsv() {
    let query = "";
    this.Childs.map(x => x.Child.Id).forEach(id => {
      query += 'arr[]=' + id + '&';
    });

    if (this.platform.is('desktop') || this.platform.is('mobileweb')) {
      var url = `${this.API_VACCINE}child/downloadcsv?${query}`;
      window.open(AuthSession.withToken(url));
    }
    else {
      var request: DownloadRequest = {
        uri: AuthSession.withToken(`${this.API_VACCINE}child/downloadcsv?${query}`),
        title: 'Child Alerts CSV',
        description: '',
        mimeType: '',
        visibleInDownloadsUi: true,
        notificationVisibility: NotificationVisibility.VisibleNotifyCompleted,
        destinationInExternalFilesDir: {
          dirType: 'Downloads',
          subPath: 'Child Alerts.csv'
        }
      };
      this.downloader.download(request)
        .then((location: string) => console.log('File downloaded at:' + location))
        .catch((error: any) => console.error(error));
    }
  }

  async sendSMS(child: any) {
    const loading = await this.loadingController.create({
      message: "Loading"
    });
    await loading.present();
    for (let i = 0; i < child.length; i++) {
      let message = this.generateSMS(child[i]);
    }
    loading.dismiss();
  }

  generateSMS(schedule) {
    var sms1 = 'Reminder: Vaccination for ';
    sms1 += schedule.Child.Name + ' is due on ' + schedule.Date;
    sms1 += ' (' + schedule.Dose.Name + ' )';
    return sms1;
  }

  async sendAlertMsg(id, childMobile, message) {
    if (this.SMSKey == 0) {
      await this.alertService
        .sendIndividualAlertMsg(this.numOfDays, id)
        .subscribe(
          res => {
            if (res.IsSuccess) {
              this.toastService.create("Alerts has been sent successfully");
            } else {
              this.toastService.create('Error: Failed to send alert\nTry again', 'danger', false, 3000);
            }
          },
          err => {
            this.toastService.create('Error: Server failure', 'danger', false, 3000);
          }
        );
    } else {
      this.androidPermissions
        .checkPermission(this.androidPermissions.PERMISSION.SEND_SMS)
        .then(
          success => {
            if (!success.hasPermission) {
              this.androidPermissions
                .requestPermission(this.androidPermissions.PERMISSION.SEND_SMS)
                .then(
                  success => {
                    this.sendMessage(childMobile, message);
                  },
                  err => {
                    console.error(err);
                  }
                );
            } else {
              this.sendMessage(childMobile, message);
            }
          },
          err => {
            this.androidPermissions
              .requestPermission(this.androidPermissions.PERMISSION.SEND_SMS)
              .then(
                success => {
                  this.sendMessage(childMobile, message);
                },
                err => {
                  console.error(err);
                }
              );
          }
        );
    }
  }

  async sendMessage(childMobile, message) {
    this.sms.send('+92' + childMobile, message)
      .then(() => {
        let obj = { 'toNumber': '+92' + childMobile, 'message': message, 'created': Date.now(), 'status': true };
        this.Messages.push(obj);
        this.storage.set(environment.MESSAGES, this.Messages);
        this.toastService.create("Message Sent Successful");
      }).catch((error) => {
        this.toastService.create("Message Sent Failed", "danger");
        let obj = { 'toNumber': '+92' + childMobile, 'message': message, 'created': Date.now(), 'status': false };
        this.Messages.push(obj);
        this.storage.set(environment.MESSAGES, this.Messages);
      });
  }

  callFunction(celnumber: string) {
    const formattedNumber = celnumber.startsWith('0') ? celnumber : `0${celnumber}`;
    this.callNumber.callNumber(formattedNumber, true)
      .then(res => console.log('Launched dialer!', res))
      .catch(err => console.log('Error launching dialer', err));
  }

  async sendMsgsThroughList() {
    let allMessages: any[] = [];
    const loading = await this.loadingController.create({
      message: "Loading Messages"
    });
    await loading.present();
    
    // Send messages for all clinics
    try {
      const { forkJoin } = await import('rxjs');
      const isPA = this.usertype && this.usertype.UserType === 'PA';
      const paId = isPA ? Number(this.usertype.PAId) : undefined;
      const doctorId = isPA ? undefined : Number(this.doctorId);
      const messageRequests = this.allClinicIds.map(clinicId =>
        this.alertService.sendMsgsThroughDictionary(0, clinicId.toString(), paId, doctorId)
      );
      
      forkJoin(messageRequests).subscribe(
        (responses: any[]) => {
          responses.forEach(response => {
            if (response.IsSuccess && response.ResponseData) {
              allMessages = allMessages.concat(response.ResponseData);
            }
          });
          
          if (allMessages.length > 0) {
            this.toastService.create('Success: Generated messages', 'success', false, 3000);
            this.sendMessagesToChildren(allMessages);
          } else {
            this.toastService.create('Error: No messages generated', 'danger', false, 6000);
          }
          loading.dismiss();
        },
        (err) => {
          this.toastService.create('Error: Server failure', 'danger', false, 3000);
          loading.dismiss();
        }
      );
    } catch (error) {
      loading.dismiss();
      this.toastService.create('Error loading messages', 'danger');
    }
  }

  async sendMessagesToChildren(listMessages: any) {
    const loading = await this.loadingController.create({
      message: "Sending Messages"
    });
    await loading.present();
    await listMessages.forEach(element => {
      this.sendAlertMsg(element.ChildId, element.MobileNumber, element.SMS);
    });
    loading.dismiss();
  }

 async openWhatsApp(mobileNumber: string, childName: string, doseName: string, child: any) {
  const go = await confirmIfSentToday(this.alertCtrl, this.vaccineService.getAlertStatus(child.Id),
    child, this.STAMPS, 'AlertSentAt', 'whatsapp', child.Child.Name);
  if (!go) return;
  if (this.isVaccinePk) { this.sendReadyText(child, 'whatsapp'); return; }
  const isPA = this.usertype && this.usertype.UserType === 'PA';
  const paId = isPA ? Number(this.usertype.PAId) : undefined;
  const doctorId = isPA ? undefined : Number(this.doctorId);
  this.vaccineService.getDosesForChild(child.Child.Id, this.formatDateToString(this.selectedDate), child._sourceClinicId, paId, doctorId).subscribe(
    (response) => {
      if (response.IsSuccess && response.ResponseData) {
        const doseNames = response.ResponseData.map((dose: any) => dose.Name).join(', ');
        const mobile = response.ResponseData[0].CountryCode + mobileNumber;
        const childName = child.Child.Name;
        const clinicName = response.ResponseData[0] && response.ResponseData[0].Clinic ? response.ResponseData[0].Clinic.Name : 'Unknown Clinic';
        const clinicPhoneNumber = response.ResponseData[0] && response.ResponseData[0].Clinic ? response.ResponseData[0].Clinic.PhoneNumber : 'Unknown Phone Number';
        const password = child.Child.User.Password ? child.Child.User.Password : '******';

        // Direct auto-login deep link into this child's vaccine page in the
        // parent app. The signed token (minted by the API) logs the parent in
        // and lands on the schedule, so no manual login is needed. Falls back to
        // a plain deep link if the API didn't return a token.
        const childId = response.ResponseData[0].ChildId || child.Child.Id;
        const linkToken = response.ResponseData[0].LinkToken || '';
        const recordLink = 'https://client.vaccinationcentre.com/child/vaccine/' + childId +
          (linkToken ? '?t=' + encodeURIComponent(linkToken) : '');

        const message = encodeURIComponent(
          `Reminder: Vaccination ${doseNames} for ${childName} is due. Please confirm your appointment.\n` +
          `Clinic: ${clinicName}\nPhone: ${clinicPhoneNumber}\n` +
          `View your child's vaccination record: ${recordLink}\nID: ${mobileNumber || ''}\nPassword: ${password}\n` +
          `Thanks, ${this.displayName}`
        );
        let whatsappUrl: string;
        if (this.platform.is('android') || this.platform.is('ios')) {
          whatsappUrl = `whatsapp://send?phone=${mobile}&text=${message}`;
        } else {
          whatsappUrl = `https://web.whatsapp.com/send?phone=+${mobile}&text=${message}`;
        }
        window.open(whatsappUrl, '_system');

        // Fire-and-forget: persist "sent" so the tick survives reload/logout-login.
        // Only called here, inside the success branch, so a failed fetch never marks sent.
        this.vaccineService.markAlertSent(child.Id, 'whatsapp').subscribe(
          () => { child.AlertSentAt = nowInstant(); },
          (err) => console.error('Error marking alert sent:', err)
        );

      } else {
        console.error('API Response Error: No doses available or ResponseData is undefined.', response);
      }
    },
    (error) => {
      console.error('Error fetching doses:', error);
    }
  );
}

  // Doctor 1's patients are Vaccine.pk clients: the API writes their reminder, app first (ALERT_APP_LINK_SPEC.md v2).
  private get isVaccinePk(): boolean {
    return Number(this.doctorId) === 1;
  }

  private sendReadyText(child: any, channel: 'whatsapp' | 'sms') {
    this.vaccineService.getAlertText(child.Child.Id, this.formatDateToString(this.selectedDate)).subscribe(
      (res) => {
        if (!res || !res.IsSuccess || !res.ResponseData) {
          this.toastService.create((res && res.Message) || 'Could not prepare the message.', 'danger');
          return;
        }
        openReadyText(this.platform, channel, res.ResponseData);
        this.vaccineService.markAlertSent(child.Id, channel).subscribe(
          () => { child[channel === 'sms' ? 'SmsSentAt' : 'AlertSentAt'] = nowInstant(); },
          (err) => console.error('Error marking alert sent:', err)
        );
      },
      () => this.toastService.create('Could not prepare the message. Please try again.', 'danger')
    );
  }

  // Shortened SMS: dose + child + record link + the parent's ID and password (owner, 2026-12-16).
  // Clinic, phone and sign-off stay in the fuller WhatsApp message (openWhatsApp). User still taps Send in their Messages app,
  // so any reply (e.g. "how much does this cost?") lands where the doctor can see it.
  async openSms(mobileNumber: string, childName: string, doseName: string, child: any) {
    const go = await confirmIfSentToday(this.alertCtrl, this.vaccineService.getAlertStatus(child.Id),
      child, this.STAMPS, 'SmsSentAt', 'sms', child.Child.Name);
    if (!go) return;
    if (this.isVaccinePk) { this.sendReadyText(child, 'sms'); return; }
    const isPA = this.usertype && this.usertype.UserType === 'PA';
    const paId = isPA ? Number(this.usertype.PAId) : undefined;
    const doctorId = isPA ? undefined : Number(this.doctorId);
    this.vaccineService.getDosesForChild(child.Child.Id, this.formatDateToString(this.selectedDate), child._sourceClinicId, paId, doctorId).subscribe(
      (response) => {
        if (response.IsSuccess && response.ResponseData) {
          const doseNames = response.ResponseData.map((dose: any) => dose.Name).join(', ');
          const childNm = child.Child.Name;

          const childId = response.ResponseData[0].ChildId || child.Child.Id;
          const linkToken = response.ResponseData[0].LinkToken || '';
          const recordLink = 'https://client.vaccinationcentre.com/child/vaccine/' + childId +
            (linkToken ? '?t=' + encodeURIComponent(linkToken) : '');

          const password = child.Child.User.Password ? child.Child.User.Password : '******';
          const message = `Vaccination ${doseNames} for ${childNm} is due. ${recordLink}\nID: ${mobileNumber}\nPassword: ${password}`;

          const mobile = mobileNumber.replace(/^0+/, '');
          // iOS wants '&body=' before the number's query string, Android/others use '?body='.
          const separator = this.platform.is('ios') ? '&' : '?';
          const smsUrl = `sms:${mobile}${separator}body=${encodeURIComponent(message)}`;
          window.open(smsUrl, '_system');

          // Fire-and-forget: persist "sent" so the tick survives reload/logout-login.
          this.vaccineService.markAlertSent(child.Id, 'sms').subscribe(
            () => { child.SmsSentAt = nowInstant(); },
            (err) => console.error('Error marking alert sent:', err)
          );
        } else {
          console.error('API Response Error: No doses available or ResponseData is undefined.', response);
        }
      },
      (error) => {
        console.error('Error fetching doses:', error);
      }
    );
  }

  formatDateToString(date: string | Date): string {
    return parseDay(date instanceof Date ? dayFromPicker(date) : date);
  }

  onDateChange(event: any) {
    this.selectedDate = dayFromPicker(event.value);
    console.log('Selected Date:', this.selectedDate);
    this.getAlerts(this.selectedDate);
  }

  getAlerts(date: string) {
    const formattedDate = this.formatDateToString(date);
    // Always fetch from all clinics
    this.getAllClinicsAlerts(0, formattedDate);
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
    const go = await confirmIfSentToday(this.alertCtrl, this.vaccineService.getAlertStatus(child.Id),
      child, this.STAMPS, 'CallAt', 'call', child.Child.Name);
    if (!go) return;
    openDialer(telNumber(user.MobileNumber, user.CountryCode));
    this.vaccineService.markAlertSent(child.Id, 'call').subscribe(
      () => { child.CallAt = nowInstant(); },
      (err) => console.error('Error marking call:', err)
    );
  }
}