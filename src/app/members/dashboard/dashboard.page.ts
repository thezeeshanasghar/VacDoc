import { Component, OnInit } from "@angular/core";
import { LoadingController, ToastController } from "@ionic/angular";
import { ClinicService } from "src/app/services/clinic.service";
import { Storage } from "@ionic/storage";
import { environment } from "src/environments/environment";
import { ToastService } from "src/app/shared/toast.service";
import { AndroidPermissions } from '@ionic-native/android-permissions/ngx';
import { IonRouterOutlet, Platform } from '@ionic/angular';
import { Router } from '@angular/router';
import { Plugins } from '@capacitor/core';
import { DashboardService } from "src/app/services/dashboard.service";
import { PaService } from "src/app/services/pa.service";
import { PaTodoCountService } from 'src/app/services/pa-todo-count.service';
import { ManagerService } from "src/app/services/manager.service";
import { ChildService } from "src/app/services/child.service";
import { PaymentProofService } from "src/app/services/payment-proof.service";

const { App } = Plugins;

@Component({
  selector: "app-dashboard",
  templateUrl: "./dashboard.page.html",
  styleUrls: ["./dashboard.page.scss"]
})
export class DashboardPage implements OnInit {
  Clinics: any = [];
  clinic: any;
  doctorId: any;
  NewClinics: any = [];
  DelClinics: any = [];
  Messages: any = [];
  Children: any;
  DashboardService: any;
  totalChildCount: number;
  clinicCount: any;
  totalAlertsCount: number;
  clinicsExist: boolean = false;
  futureAlertsCount: number;
  currentMonthGivenDosesCount: number = 0;
  totalRevenue: number = 0;

  user: any;
  userName: string = '';
  isPa: boolean = false;
  isManager: boolean = false;
  dashFx: boolean = false;                  // doctor only: tile motion + depth

  showPatients: boolean = true;
  showAlerts: boolean = true;
  showAnalytics: boolean = true;
  showSchedule: boolean = true;
  showClinics: boolean = true;
  showStock: boolean = true;
  showFinancial: boolean = false;
  showSalesReport: boolean = false;
  showVacation: boolean = true;
  showAgent: boolean = false;
  showPersonalAssistant: boolean = false;
  showPaAssignmentTracking: boolean = false;
  showShift: boolean = false;               // PA: Start/End shift (location sharing), Doctor 1 only
  showAssistantLocations: boolean = false;  // Doctor 1 only
  showColdChain: boolean = false;
  assignmentCount: number = 0;
  showCompleteProfilePrompt: boolean = false;

  constructor(
    private loadingController: LoadingController,
    public clinicService: ClinicService,
    private toastService: ToastService,
    private dashboardService: DashboardService,
    private storage: Storage,
    private androidPermissions: AndroidPermissions,
    public platform: Platform,
    private routerOutlet: IonRouterOutlet,
    private router: Router,
    private paService: PaService,
    private paTodoCount: PaTodoCountService,
    private managerService: ManagerService,
    private childService: ChildService,
    private proofService: PaymentProofService
  ) {}

  // Online payments this PA still owes a screenshot for (empty until the doctor's start day).
  proofNeeded: any[] = [];

  loadProofs() {
    if (!this.user || this.user.UserType !== 'PA') { this.proofNeeded = []; return; }
    this.proofService.mine().subscribe(
      res => {
        const d = res && res.IsSuccess ? res.ResponseData : null;
        this.proofNeeded = d && d.Enabled && d.Items ? d.Items.filter(function (x) { return !x.HasPhoto; }) : [];
      },
      () => { this.proofNeeded = []; }
    );
  }

  // Opens the Photos needed list on a patient's Vaccines page, where the upload sheet lives.
  openProofNeeded() {
    const visit = this.proofNeeded.filter(function (x) { return !!x.ChildId; })[0];
    if (!visit) {
      this.toastService.create("Open any patient's Vaccines page and tap Photos needed", "warning");
      return;
    }
    this.router.navigate(['/members/child/vaccine', visit.ChildId], { queryParams: { photos: 1 } });
  }

  async ngOnInit() {
    this.doctorId = await this.storage.get(environment.DOCTOR_Id);
    this.user = await this.storage.get(environment.USER);
    const doctorProfile = await this.storage.get(environment.DOCTOR);
    if (this.user && this.user.UserType === 'PA') {
      if (this.user.Name) {
        this.userName = this.user.Name;
      } else if (this.user.PAId) {
        this.paService.getPa(String(this.user.PAId)).subscribe(res => {
          if (res && res.IsSuccess && res.ResponseData) this.userName = res.ResponseData.Name || '';
        });
      }
    } else if (this.user && this.user.UserType === 'MANAGER') {
      if (this.user.Name) {
        this.userName = this.user.Name;
      } else if (this.user.ManagerId) {
        this.managerService.getManager(String(this.user.ManagerId)).subscribe(res => {
          if (res && res.IsSuccess && res.ResponseData) this.userName = res.ResponseData.Name || '';
        });
      }
    } else {
      this.userName = (doctorProfile && (doctorProfile.DisplayName || doctorProfile.FirstName)) || '';
      await this.checkCompleteProfilePrompt(doctorProfile);
    }

    const loading = await this.loadingController.create({ message: "Loading ..." });
    await loading.present();

    try {
      await this.loadPermissions();
      await this.getClinics();
    } catch (error) {
      console.error("Error while loading dashboard data:", error);
      this.toastService.create("Error loading dashboard data", "danger");
    } finally {
      // set once the tile list is final, so all tiles animate in together
      this.dashFx = !!this.user && this.user.UserType !== 'PA' && this.user.UserType !== 'MANAGER';
      loading.dismiss();
    }

    await this.storage.get(environment.ON_CLINIC).then(clinic => {
      this.clinic = clinic;
      if (this.clinic) {
        this.clinicService.updateClinic(this.clinic);
      } else {
        this.getClinics();
      }
    });
  }

  private async loadPermissions() {
    if (this.user && this.user.UserType === 'PA') {
      this.isPa = true;
      try {
        const perm = await this.paService.getPaPermissions(Number(this.user.PAId)).toPromise();
        this.showPatients  = (perm && perm.SearchPatient)    || false;
        this.showAlerts    = (perm && perm.ViewAlerts)       || false;
        this.showAnalytics = (perm && perm.ViewAnalytics)    || false;
        this.showSchedule  = (perm && perm.ViewSchedule)     || false;
        this.showClinics   = (perm && perm.SetClinicOnline)  || false;
        this.showStock     = (perm && (perm.StockSuppliers || perm.StockPurchaseBills || perm.StockOverview || perm.StockAdjust || perm.StockTransfer || perm.StockDirectSale || perm.StockReports)) || false;
        this.showVacation  = (perm && perm.SetVacationDates) || false;
        this.showFinancial = false;
        this.showSalesReport = false;
        this.showAgent     = false;
        this.showPersonalAssistant = false;
        this.showPaAssignmentTracking = (perm && perm.ViewPaAssignmentStatus) || false;
        this.showShift = Number(this.doctorId) === 1 && !!(perm && perm.TrackLocation);
        // Doctor must have Cold Chain enabled (VacAdmin-controlled, cached under
        // environment.DOCTOR at login) AND this PA must hold ColdChainEntry.
        const doctorProfile = await this.storage.get(environment.DOCTOR);
        const doctorAllowsColdChain = !!(doctorProfile && doctorProfile.AllowColdChain);
        this.showColdChain = doctorAllowsColdChain && !!(perm && perm.ColdChainEntry);
        this.paTodoCount.get().then(n => { if (n !== null) { this.assignmentCount = n; } });
      } catch (e) {
        this.showPatients = this.showAlerts = this.showAnalytics =
          this.showSchedule = this.showClinics = this.showStock =
          this.showVacation = false;
        this.showFinancial = false;
        this.showSalesReport = false;
        this.showColdChain = false;
      }
    } else if (this.user && this.user.UserType === 'MANAGER') {
      this.isManager = true;
      // Manager is pure oversight + patient registration - no clinical, stock, or
      // financial visibility at all, regardless of any permission flag.
      this.showAlerts = false;
      this.showAnalytics = false;
      this.showSchedule = false;
      this.showClinics = false;
      this.showStock = false;
      this.showVacation = false;
      this.showFinancial = false;
      this.showSalesReport = false;
      this.showAgent = false;
      this.showPersonalAssistant = false;
      this.showColdChain = false;
      // Patient registration is always on for a Manager with clinic access.
      this.showPatients = true;
      try {
        const perm = await this.managerService.getManagerPermissions(Number(this.user.ManagerId)).toPromise();
        this.showPaAssignmentTracking = (perm && perm.ViewPaAssignmentStatus) || false;
      } catch (e) {
        this.showPaAssignmentTracking = false;
      }
    } else {
      // Doctor permissions from user/doctor profile flags
      this.showStock     = this.user && this.user.AllowInventory !== false;
      this.showFinancial = this.user && this.user.AllowFinancial === true;
      this.showSalesReport = this.user && this.user.AllowSalesReport === true;
      this.showAnalytics = this.user && this.user.AllowAnalytics === true;
      this.showAgent     = this.user && this.user.AllowAgent === true;
      this.showPersonalAssistant = this.doctorId === 1;
      this.showAssistantLocations = Number(this.doctorId) === 1;
      this.showPaAssignmentTracking = true;
      // Doctor always has full access to their own Cold Chain module once
      // the platform admin has enabled it — no PA-style flag needed here.
      this.showColdChain = this.user && this.user.AllowColdChain === true;
      this.showVacation  = true;
      this.showClinics   = true;
      this.showPatients  = true;
      this.showAlerts    = true;
      this.showSchedule  = true;
    }
  }

  private async checkCompleteProfilePrompt(doctorProfile: any) {
    const hasAnyProfileField = !!(doctorProfile && (doctorProfile.PMDC || doctorProfile.Qualification || doctorProfile.AdditionalInfo));
    if (hasAnyProfileField) {
      this.showCompleteProfilePrompt = false;
      return;
    }
    const dismissed = await this.storage.get(environment.PROFILE_PROMPT_DISMISSED + '_' + this.doctorId);
    this.showCompleteProfilePrompt = !dismissed;
  }

  dismissCompleteProfilePrompt() {
    this.showCompleteProfilePrompt = false;
    this.storage.set(environment.PROFILE_PROMPT_DISMISSED + '_' + this.doctorId, true);
  }

  async ionViewDidEnter() {
    if (!this.user) { this.user = await this.storage.get(environment.USER); }
    this.loadProofs();
    this.storage.set(environment.SMS, 1);
    if (!this.platform.is('desktop') && !this.platform.is('mobileweb')) {
      this.androidPermissions.checkPermission(this.androidPermissions.PERMISSION.SEND_SMS).then(
        result => {
          if (!result.hasPermission) {
            this.androidPermissions.requestPermission(this.androidPermissions.PERMISSION.SEND_SMS);
          }
        }
      );
    }
  }

  async getClinics() {
    if (this.user && this.user.UserType === 'PA') {
      return this.getPaClinics();
    }
    if (this.user && this.user.UserType === 'MANAGER') {
      return this.getManagerClinics();
    }
    return new Promise<void>((resolve, reject) => {
      this.clinicService.getClinics(this.doctorId).subscribe(
        res => {
          if (res.IsSuccess) {
            this.Clinics = res.ResponseData;
            this.clinicCount = this.Clinics.length;
            this.clinicsExist = this.clinicCount > 0;
            if (!this.clinicsExist) {
                this.router.navigateByUrl('/members/doctor/clinic/add');
                resolve();
                return;
            }
            this.storage.set(environment.CLINICS, this.Clinics);
            for (let i = 0; i < this.Clinics.length; i++) {
              if (this.Clinics[i].IsOnline) {
                this.storage.set(environment.CLINIC_Id, this.Clinics[i].Id);
                this.storage.set(environment.ON_CLINIC, this.Clinics[i]);
                this.clinicService.updateClinic(this.Clinics[i]);
              }
            }
            resolve();
          } else {
            this.clinicsExist = false;
            this.toastService.create(res.Message, "danger");
            reject(res.Message);
          }
        },
        err => {
          this.clinicsExist = false;
          this.toastService.create(err, "danger");
          reject(err);
        }
      );
    });
  }

  private getPaClinics() {
    return new Promise<void>((resolve, reject) => {
      this.paService.getPaClinics(Number(this.user.PAId)).subscribe(
        res => {
          if (res.IsSuccess) {
            this.Clinics = res.ResponseData;
            this.clinicCount = this.Clinics.length;
            this.clinicsExist = this.clinicCount > 0;
            this.storage.set(environment.CLINICS, this.Clinics);
            for (let i = 0; i < this.Clinics.length; i++) {
              if (this.Clinics[i].IsOnline) {
                this.storage.set(environment.CLINIC_Id, this.Clinics[i].Id);
                this.storage.set(environment.ON_CLINIC, this.Clinics[i]);
                this.clinicService.updateClinic(this.Clinics[i]);
              }
            }
            resolve();
          } else {
            this.clinicsExist = false;
            reject(res.Message);
          }
        },
        err => {
          this.clinicsExist = false;
          reject(err);
        }
      );
    });
  }

  private getManagerClinics() {
    return new Promise<void>((resolve, reject) => {
      this.managerService.getManagerClinics(Number(this.user.ManagerId)).subscribe(
        res => {
          if (res.IsSuccess) {
            this.Clinics = res.ResponseData;
            this.clinicCount = this.Clinics.length;
            this.clinicsExist = this.clinicCount > 0;
            this.storage.set(environment.CLINICS, this.Clinics);
            // No IsOnline write here - ManagerAccess has no "currently online clinic"
            // concept, unlike PaAccess.
            resolve();
          } else {
            this.clinicsExist = false;
            reject(res.Message);
          }
        },
        err => {
          this.clinicsExist = false;
          reject(err);
        }
      );
    });
  }

  // async getCombinedDashboardData() {
  //   debugger
  //   return new Promise<void>((resolve, reject) => {
  //     this.dashboardService.getCombinedDashboardData(this.doctorId).subscribe(
  //       res => {
  //         if (res) {
  //           debugger
  //           this.Children = res.CurrentMonthChildCount;
  //           this.totalChildCount = res.TotalChildCount;
  //           this.totalAlertsCount = res.TotalAlertsCount;
  //           this.futureAlertsCount = res.FutureAlertsCount;
  //           this.currentMonthGivenDosesCount = res.GivenDosesCount;
  //           this.totalRevenue = res.TotalRevenue;
  //           resolve();
  //         } else {
  //           this.toastService.create("Failed to fetch combined dashboard data", "danger");
  //           reject("Unexpected response format");
  //         }
  //       },
  //       err => {
  //         this.toastService.create("Error fetching combined dashboard data", "danger");
  //         reject(err);
  //       }
  //     );
  //   });
  // }
}