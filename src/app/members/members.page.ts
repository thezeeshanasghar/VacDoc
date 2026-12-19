// import { Component, OnInit } from "@angular/core";
// import { Storage } from "@ionic/storage";
// import { LoadingController } from "@ionic/angular";
// import { environment } from "src/environments/environment";
// import { ClinicService } from "../services/clinic.service";
// import { ToastService } from "../shared/toast.service";
// import { DoctorService } from "src/app/services/doctor.service";
// import { PaService } from "src/app/services/pa.service";
// // import { url } from "inspector";

// @Component({
//   selector: "app-members",
//   templateUrl: "./members.page.html",
//   styleUrls: ["./members.page.scss"]
// })
// export class MembersPage implements OnInit {
//   doctorData: any;
//   DoctorId: any;
//   profileImagePath: string = '';
//   Name: any;
//   hasClinics: boolean = false; // Flag to check if clinics are available
//   defaultImageUrl: string = 'assets/male.png';
//   user: any; // Declare the user property
//   constructor(
//     public loadingController: LoadingController,
//     private storage: Storage,
//     public clinicService: ClinicService,
//     private toastService: ToastService,
//     private doctorService: DoctorService,
//     private paService: PaService
//   ) {}

//   async ngOnInit() {
//     this.storage.get(environment.DOCTOR_Id).then(val => {
//       this.DoctorId = val;
//       // console.log(this.DoctorId);
//     });
//     // this.getProfile();
//     this.storage.get(environment.USER).then(val => {
//       this.user = val;
//       console.log(this.user);
//       this.checkStockPermission(this.user.PAId);
//       console.log(this.checkStockPermission(this.user.PAId));

//       this.getProfile(this.user.UserType);
//     });
//     try {
//       this.DoctorId = await this.storage.get(environment.DOCTOR_Id);
//       this.user = await this.storage.get(environment.USER);
  
//       console.log(this.user);
  
//       // Call checkPermissions and destructure the returned object
//       const { AllowStock, AllowAlert, AllowSchedule, AllowVacation, AllowAnalytics } = 
//         await this.checkPermissions(this.user.PAId);
  
//       console.log('Allow Stock:', AllowStock);
//       console.log('Allow Alert:', AllowAlert);
//       console.log('Allow Schedule:', AllowSchedule);
//       console.log('Allow Vacation:', AllowVacation);
//       console.log('Allow Analytics:', AllowAnalytics);
  
//       // Call getProfile
//       this.getProfile(this.user.UserType);
//     } catch (error) {
//       console.error('Error in ngOnInit:', error);
//     }
//     // this.checkStockPermission()
//   }

//   async checkStockPermission(id): Promise<boolean> {
//     try {
//       // Simulate an API call or logic to check stock permissions
//       const hasPermission = await this.paService.getPa(id).toPromise();
//       console.log('Stock Permission:', hasPermission);
//       return hasPermission.AllowStock; // Return true if the user has permission
//     } catch (error) {
//       console.error('Error checking stock permission:', error);
//       return false; // Return false if there's an error
//     }
//   }

//   async checkPermission(id): Promise<boolean> {
//     try {
//       // Simulate an API call or logic to check stock permissions
//       const hasPermission = await this.paService.getPa(id).toPromise();
//       console.log('Stock Permission:', hasPermission);
//       return hasPermission.AllowStock; // Return true if the user has permission
//     } catch (error) {
//       console.error('Error checking stock permission:', error);
//       return false; // Return false if there's an error
//     }
//   }

//   async checkPermissions(id: string): Promise<{ 
//     AllowStock: boolean; 
//     AllowAlert: boolean; 
//     AllowSchedule: boolean; 
//     AllowVacation: boolean; 
//     AllowAnalytics: boolean; 
//   }> {
//     try {
//       // Simulate an API call or logic to check permissions
//       const hasPermission = await this.paService.getPa(id).toPromise();
//       console.log('Permissions:', hasPermission);
  
//       // Return multiple permissions as an object
//       return {
//         AllowStock: hasPermission.AllowStock || false,
//         AllowAlert: hasPermission.AllowAlert || false,
//         AllowSchedule: hasPermission.AllowSchedule || false,
//         AllowVacation: hasPermission.AllowVacation || false,
//         AllowAnalytics: hasPermission.AllowAnalytics || false,
//       };
//     } catch (error) {
//       console.error('Error checking permissions:', error);
  
//       // Return default values in case of an error
//       return {
//         AllowStock: false,
//         AllowAlert: false,
//         AllowSchedule: false,
//         AllowVacation: false,
//         AllowAnalytics: false,
//       };
//     }
//   }
 
//   async getProfile(data: any) {
//     // console.log(data);
//     const loading = await this.loadingController.create({
//       message: "Loading Profile"
//     });

//     await loading.present();
//     this.doctorService.getDoctorProfile(this.DoctorId).subscribe(
//       res => {
//         if (res.IsSuccess) {
//           this.doctorData = res.ResponseData;
//           console.log(this.doctorData);
//           this.profileImagePath = this.doctorData.ProfileImage;
//           this.Name = this.doctorData.DisplayName;
//           const clinics = this.doctorData.Clinics;
//           this.hasClinics = clinics && clinics.length > 0;
//           console.log(clinics);
//           console.log(this.hasClinics);
//           console.log(clinics.length);

//           const hasStockPermission =  this.checkStockPermission(this.user.PAId);
//           const { AllowAlert } = await this.checkPermissions(this.user.PAId);
//           console.log('Has Stock Permission:', hasStockPermission);

//           // this.profile = [
//           //   {
//           //     title: this.Name,
//           //     url: "/members/doctor/profile",
//           //     icon: "create",
//           //     imageUrl: this.profileImagePath ? environment.RESOURCE_URL + this.profileImagePath : this.defaultImageUrl
//           //   }
//           // ];

//           // Control menu based on the number of clinics
//           if (data === "PA") {
//                       this.appPages = [
//                         {
//                           title: "Dashboard",
//                           url: "/members/dashboard",
//                           icon: "home-outline",
//                         }
//                       ];

//                       if (AllowAlert) {
//                         this.appPages.push({
//                           title: "Alerts",
//                           icon: "alert",
//                           url: "/members/alert",
//                         });
//                       }
            
//                       if (hasStockPermission) {
//                         this.appPages.push({
//                           title: "Stock Management",
//                           icon: "cube-outline",
//                           url: "/members/doctor/brand-amount"
//                         });
//                       }
//                     }else if (this.hasClinics) {
//             this.profile = [
//               {
//                 title: this.Name,
//                 url: "/members/doctor/profile",
//                 icon: "create",
//                 imageUrl: this.profileImagePath ? environment.RESOURCE_URL + this.profileImagePath : this.defaultImageUrl
//               }
//             ];
//             this.appPages = [
//               {
//                 title: "Dashboard",
//                 url: "/members/dashboard",
//                 icon: "home-outline"
//               },
//               {
//                 title: "Alerts",
//                 url: "/members/alert",
//                 icon: "alert"
//               },
//               {
//                 title: "Messages",
//                 url: "/members/message",
//                 icon: "mail-unread-outline"
//               }
//             ];

//             this.doctorPages = [
//               {
//                 title: "Clinic",
//                 url: "/members/doctor/clinic",
//                 icon: "moon-outline"
//               },
//               {
//                 title: "Schedule",
//                 url: "/members/doctor/schedule",
//                 icon: "recording-outline"
//               },
//               {
//                 title: "Vacation",
//                 url: "/members/doctor/vacation",
//                 icon: "locate"
//               },
//               {
//                 title: "Change Password",
//                 url: "/members/doctor/password",
//                 icon: "key-outline"
//               },
//               {
//                 title: "Analytics",
//                 url: "/members/doctor/analytics",
//                 icon: "stats-chart-outline"
//               },
//               {
//                 title: "Personal Assistant",
//                 url: "/members/doctor/personal-assistant",
//                 icon: "wallet-outline"
//               },
//               {
//                 title: "Stock Management",
//                 icon: "cube-outline",
//                 url: "/members/doctor/brand-amount",
//                 // children: [
//                 //   {
//                 //     title: "Stock In Hand",
//                 //     url: "/members/doctor/brand-amount",
//                 //     icon: "bar-chart-outline"  // Changed to bar chart for stock levels
//                 //   },
//                 //   {
//                 //     title: "Purchase",
//                 //     icon: "cart-outline",
//                 //     url: "/members/doctor/stock-management/add",
//                 //     children: [
//                 //       {
//                 //         title: "Add Bill",
//                 //         url: "/members/doctor/stock-management/add",
//                 //         icon: "add-circle-outline"  // Keep add icon for new bills
//                 //       },
//                 //       {
//                 //         title: "Purchase History",
//                 //         url: "/members/doctor/stock-management",
//                 //         icon: "document-text-outline"  // Changed to document for history
//                 //       },
//                 //       // {
//                 //       //   title: "Purchase Pending",
//                 //       //   url: "/members/doctor/stock-management/total",
//                 //       //   icon: "time-outline"  // Changed to time/clock for pending items
//                 //       // },
//                 //       {
//                 //         title: "Purchase Report",
//                 //         url: "/members/doctor/stock-management/total",
//                 //         icon: "stats-chart-outline"  // Changed to stats for reports
//                 //       }
//                 //     ]
//                 //   },
//                 //   {
//                 //     title: "Adjust Stock",
//                 //     url: "/members/doctor/stock-management/adjust",
//                 //     icon: "sync-outline"  // Changed to sync for stock adjustment
//                 //   },
//                 //   {
//                 //     title: "Sales Report",
//                 //     url: "/members/doctor/stock-management/salesreport",
//                 //     icon: "trending-up-outline"  // Changed to trending up for sales
//                 //   }
//                 // ],
//                 // isOpen: false
//               }
//             ];

//             this.childPages = [
//               {
//                 title: "Patients",
//                 url: "/members/child",
//                 icon: "accessibility-outline"
//               },
//               {
//                 title: "Add",
//                 url: "/members/child/add",
//                 icon: "person-add-outline"
//               }
//             ];
//           } else {
//             this.doctorPages = [
//               {
//                 title: "Dashboard",
//                 url: "/members/dashboard",
//                 icon: "home-outline"
//               },
//               {
//                 title: "Clinic",
//                 url: "/members/doctor/clinic",
//                 icon: "moon-outline"
//               },
//               {
//                 title: "Change Password",
//                 url: "/members/doctor/password",
//                 icon: "key-outline"
//               },
//             ];
//             this.appPages = [];
//             this.childPages = [];
//           }

//           loading.dismiss();
//         } else {
//           loading.dismiss();
//           this.toastService.create(res.Message, "danger");
//         }
//       },
//       err => {
//         loading.dismiss();
//         this.toastService.create(err, "danger");
//       }
//     );
//   }

//   // async getProfile(data: any) {
//   //   const loading = await this.loadingController.create({
//   //     message: "Loading Profile"
//   //   });
  
//   //   await loading.present();
  
//   //   this.doctorService.getDoctorProfile(this.DoctorId).subscribe(
//   //     async (res) => {
//   //       if (res.IsSuccess) {
//   //         this.doctorData = res.ResponseData;
//   //         console.log(this.doctorData);
  
//   //         this.profileImagePath = this.doctorData.ProfileImage;
//   //         this.Name = this.doctorData.DisplayName;
  
//   //         const clinics = this.doctorData.Clinics;
//   //         this.hasClinics = clinics && clinics.length > 0;
  
//   //         console.log(clinics);
//   //         console.log(this.hasClinics);
//   //         console.log(clinics.length);
  
//   //         // Check stock permission
//   //         const hasStockPermission = await this.checkStockPermission(this.user.PAId);
//   //         console.log('Has Stock Permission:', hasStockPermission);
  
//   //         if (data === "PA") {
//   //           this.appPages = [
//   //             {
//   //               title: "Dashboard",
//   //               url: "/members/dashboard",
//   //               icon: "home-outline",
//   //             }
//   //           ];
  
//   //           if (hasStockPermission) {
//   //             this.appPages.push({
//   //               title: "Stock Management",
//   //               icon: "cube-outline",
//   //               url: "/members/doctor/brand-amount"
//   //             });
//   //           }
//   //         } else if (this.hasClinics) {
//   //           this.profile = [
//   //             {
//   //               title: this.Name,
//   //               url: "/members/doctor/profile",
//   //               icon: "create",
//   //               imageUrl: this.profileImagePath
//   //                 ? environment.RESOURCE_URL + this.profileImagePath
//   //                 : this.defaultImageUrl
//   //             }
//   //           ];
  
//   //           this.appPages = [
//   //             {
//   //               title: "Dashboard",
//   //               url: "/members/dashboard",
//   //               icon: "home-outline"
//   //             },
//   //             {
//   //               title: "Alerts",
//   //               url: "/members/alert",
//   //               icon: "alert"
//   //             },
//   //             {
//   //               title: "Messages",
//   //               url: "/members/message",
//   //               icon: "mail-unread-outline"
//   //             }
//   //           ];
  
//   //           if (hasStockPermission) {
//   //             this.appPages.push({
//   //               title: "Stock Management",
//   //               icon: "cube-outline",
//   //               url: "/members/doctor/brand-amount"
//   //             });
//   //           }
//   //         } else {
//   //           this.doctorPages = [
//   //             {
//   //               title: "Dashboard",
//   //               url: "/members/dashboard",
//   //               icon: "home-outline"
//   //             },
//   //             {
//   //               title: "Clinic",
//   //               url: "/members/doctor/clinic",
//   //               icon: "moon-outline"
//   //             },
//   //             {
//   //               title: "Change Password",
//   //               url: "/members/doctor/password",
//   //               icon: "key-outline"
//   //             }
//   //           ];
//   //           this.appPages = [];
//   //           this.childPages = [];
//   //         }
  
//   //         loading.dismiss();
//   //       } else {
//   //         loading.dismiss();
//   //         this.toastService.create(res.Message, "danger");
//   //       }
//   //     },
//   //     (err) => {
//   //       loading.dismiss();
//   //       this.toastService.create(err, "danger");
//   //     }
//   //   );
//   // }
//   public profile: any = [];
//   public appPages: any = [];
//   public doctorPages: any = [];
//   public childPages: any = [];

//   clearStorage() {
//     this.storage.clear();
//     this.clinicService.clinics = null;
//     this.clinicService.doctorId = null;
//     this.clinicService.OnlineClinicId = null;
//   }
// }

import { Component, OnInit } from "@angular/core";
import { Router } from "@angular/router";
import { Storage } from "@ionic/storage";
import { LoadingController } from "@ionic/angular";
import { environment } from "src/environments/environment";
import { ClinicService } from "../services/clinic.service";
import { ToastService } from "../shared/toast.service";
import { DoctorService } from "src/app/services/doctor.service";
import { PaService } from "src/app/services/pa.service";
import { ManagerService } from "src/app/services/manager.service";
import { ChildService } from "src/app/services/child.service";
import { BookingService } from "src/app/services/booking.service";
import { NotificationService } from "src/app/services/notification.service";
import { ReferralService } from "src/app/services/referral.service";
import { FeatureAccessService, DoctorFeature } from "src/app/services/feature-access.service";
import { PushService } from "src/app/services/push.service";

@Component({
  selector: "app-members",
  templateUrl: "./members.page.html",
  styleUrls: ["./members.page.scss"]
})
export class MembersPage implements OnInit {
  doctorData: any;
  DoctorId: any;
  profileImagePath: string = '';
  Name: any;
  hasClinics: boolean = false; // Flag to check if clinics are available
  defaultImageUrl: string = 'assets/male.png';
  user: any; // Declare the user property
  public profile: any = [];
  // Menu glyphs: maps the ionicon names used in the page lists to the custom
  // SVGs in assets/menu-icons. Unmapped names fall back to the ionicon.
  private menuIconMap: any = {
    "create": "user", "home-outline": "grid", "moon-outline": "home", "recording-outline": "cal",
    "locate": "sun", "key-outline": "key", "stats-chart-outline": "chart", "bar-chart-outline": "chart",
    "calendar-outline": "cal", "notifications-outline": "bell", "alert-circle-outline": "tick",
    "wallet-outline": "team", "people-outline": "team", "people-circle-outline": "team",
    "cube-outline": "box", "clipboard-outline": "book", "pricetag-outline": "tag",
    "thermometer-outline": "thermo"
  };

  menuIconSrc(name: string): string {
    const f = this.menuIconMap[name];
    return f ? "assets/menu-icons/" + f + ".svg" : undefined;
  }

  public appPages: any = [];
  public doctorPages: any = [];
  public childPages: any = [];
  public pendingBookingsCount: number = 0;
  public unreadNotificationCount: number = 0;
  public pendingReferralCount: number = 0;
  public paAssignmentCount: number = 0;
  public isPaUser: boolean = false;
  public isManagerUser: boolean = false;

  constructor(
    private router: Router,
    private push: PushService,
    public loadingController: LoadingController,
    private storage: Storage,
    public clinicService: ClinicService,
    private toastService: ToastService,
    private doctorService: DoctorService,
    private paService: PaService,
    private managerService: ManagerService,
    private childService: ChildService,
    private bookingService: BookingService,
    private notificationService: NotificationService,
    private referralService: ReferralService,
    private featureAccess: FeatureAccessService,
  ) {}

  async ngOnInit() {
    // Shell persists for the whole session (only its nested outlet's children
    // swap), so this keeps the sidebar badge in sync whenever a notification
    // is read from any page, without needing ionViewWillEnter to refire.
    this.notificationService.unreadCountChanged$.subscribe(() => {
      this.loadUnreadNotificationCount();
    });

    try {
      // Retrieve DoctorId and User from storage
      this.DoctorId = await this.storage.get(environment.DOCTOR_Id);
      this.user = await this.storage.get(environment.USER);
  
      console.log(this.user);
  
      if (this.user.UserType === "PA") {
        const permissions = await this.checkPermissions(this.user.PAId);
        if (permissions) {
          console.log('Permissions:', permissions);
        }
      }
  
      // Call getProfile
      this.getProfile(this.user.UserType);
    } catch (error) {
      console.error('Error in ngOnInit:', error);
    }
  }

  async checkPermissions(id: string): Promise<{
    AllowStock: boolean;
    AllowAlert: boolean;
    AllowSchedule: boolean;
    AllowVacation: boolean;
    AllowAnalytics: boolean;
    AllowClinic: boolean;
    AllowChild: boolean;
    AllowColdChain: boolean;
  }> {
    // Cold Chain also requires the doctor's own AllowColdChain flag — a PA
    // can never see a feature the doctor hasn't enabled, regardless of their
    // own permission flag. Same combined gate as dashboard.page.ts.
    const doctorAllowsColdChain = !!(this.doctorData && this.doctorData.AllowColdChain);
    try {
      if (this.user.UserType === "PA") {
        const perm = await this.paService.getPaPermissions(Number(id)).toPromise();
        if (perm) {
          return {
            AllowStock: (perm.StockSuppliers || perm.StockPurchaseBills || perm.StockOverview || perm.StockAdjust || perm.StockTransfer || perm.StockDirectSale || perm.StockReports) || false,
            AllowAlert: perm.ViewAlerts || false,
            AllowSchedule: perm.ViewSchedule || false,
            AllowVacation: perm.SetVacationDates || false,
            AllowAnalytics: perm.ViewAnalytics || false,
            AllowClinic: perm.SetClinicOnline || false,
            AllowChild: perm.SearchPatient || false,
            AllowColdChain: doctorAllowsColdChain && (perm.ColdChainEntry || false),
          };
        }
      }
      return {
        AllowStock: false,
        AllowAlert: false,
        AllowSchedule: false,
        AllowVacation: false,
        AllowAnalytics: false,
        AllowClinic: false,
        AllowChild: false,
        AllowColdChain: false,
      };
    } catch (error) {
      console.error('Error checking permissions:', error);
      return {
        AllowStock: false,
        AllowAlert: false,
        AllowSchedule: false,
        AllowVacation: false,
        AllowAnalytics: false,
        AllowClinic: false,
        AllowChild: false,
        AllowColdChain: false,
      };
    }
  }

  async getProfile(data: any) {
    const loading = await this.loadingController.create({
      message: "Loading Profile"
    });

    await loading.present();
    this.doctorService.getDoctorProfile(this.DoctorId).subscribe(
      async (res) => {
        if (res.IsSuccess) {
          this.doctorData = res.ResponseData;
          // Same rule as FeatureGuard on the routes, so menu and page always agree.
          const allows = (f: DoctorFeature) => FeatureAccessService.doctorAllows(this.doctorData, f);
          const inventoryAllowed   = allows('inventory');
          const financialAllowed   = allows('financial');
          const agentAllowed       = allows('agent');
          const analyticsAllowed   = allows('analytics');
          const assistantAllowed   = allows('assistant');
          const coldChainAllowed   = allows('coldChain');
          const managerAllowed     = allows('manager');
          this.profileImagePath = this.doctorData.ProfileImage;
          this.Name = this.doctorData.DisplayName;
          const clinics = this.doctorData.Clinics;
          this.hasClinics = clinics && clinics.length > 0;

          // Mandatory clinic gate: a doctor account with zero clinics can only
          // reach the clinic-add page until they create one. PAs are exempt —
          // they work under a doctor whose clinic setup is a separate concern.
          if (data !== "PA" && !this.hasClinics && !this.router.url.includes('/doctor/clinic')) {
            this.router.navigate(['/members/doctor/clinic/add']);
          }
          const permissions = await this.checkPermissions(this.user.PAId);
          if (permissions) {
            const { AllowClinic, AllowAnalytics, AllowVacation, AllowSchedule, AllowChild, AllowColdChain: PaAllowColdChain } = permissions;

          if (data === "PA") {
            this.isPaUser = true;
            this.refreshPaAssignmentCount();

            // Top menu slot: the PA's own editable profile (name/photo/email),
            // shown with their avatar just like the doctor's profile entry.
            this.profile = [
              {
                title: this.user.Name || "My Profile",
                url: "/members/pa/profile",
                icon: "create",
                imageUrl: this.user.ProfileImage ? environment.RESOURCE_URL + this.user.ProfileImage : this.defaultImageUrl
              }
            ];

            this.appPages = [
              {
                title: "Dashboard",
                url: "/members/dashboard",
                icon: "home-outline",
              }
            ];

            if (AllowClinic) {
              this.appPages.push({
                  title: "Clinic",
                  url: "/members/doctor/clinic",
                  icon: "moon-outline"
              });
            }

            if (AllowAnalytics && analyticsAllowed) {
              this.appPages.push({
                title: "Analytics",
                url: "/members/doctor/analytics",
                icon: "stats-chart-outline"
              });
            }

            if (AllowVacation) {
              this.appPages.push({
                title: "Vacation",
                url: "/members/doctor/vacation",
                icon: "locate"
              });
            }

            if (AllowSchedule) {
              this.appPages.push({
                title: "Schedule",
                url: "/members/doctor/schedule",
                icon: "recording-outline"
              });
            }

            if (AllowChild) {
              this.childPages = [];
            }

            if (PaAllowColdChain) {
              this.appPages.push({
                title: "Cold Chain",
                url: "/members/doctor/cold-chain",
                icon: "thermometer-outline"
              });
            }

            this.appPages.push({
              title: "Brand Prices",
              icon: "pricetag-outline",
              url: "/members/doctor/brand-prices",
            });

            this.appPages.push({
              title: "Assignments",
              url: "/members/pa/assignments",
              icon: "clipboard-outline"
            });

          } else if (data === "MANAGER") {
            this.isManagerUser = true;
            const managerPerm = await this.managerService.getManagerPermissions(Number(this.user.ManagerId)).toPromise();
            const canViewAssignments = (managerPerm && managerPerm.ViewPaAssignmentStatus) || false;

            this.profile = [
              {
                title: this.user.Name || "My Profile",
                url: "/members/manager/profile",
                icon: "create",
                imageUrl: this.user.ProfileImage ? environment.RESOURCE_URL + this.user.ProfileImage : this.defaultImageUrl
              }
            ];

            // Manager is pure oversight + patient registration — no Clinic/Stock/Financial/
            // Alerts/Schedule/Vacation menu items, since Manager has zero permission fields
            // for any of those.
            this.appPages = [
              {
                title: "Dashboard",
                url: "/members/dashboard",
                icon: "home-outline",
              },
              {
                title: "Patients",
                url: "/members/child",
                icon: "people-outline",
              }
            ];

            if (canViewAssignments) {
              this.appPages.push({
                title: "PA Assignments",
                url: "/members/doctor/pa-assignment-tracking",
                icon: "clipboard-outline"
              });
              this.refreshPaAssignmentCount();
            }

          } else if (this.hasClinics) {
            this.profile = [
              {
                title: this.Name,
                url: "/members/doctor/profile",
                icon: "create",
                imageUrl: this.profileImagePath ? environment.RESOURCE_URL + this.profileImagePath : this.defaultImageUrl
              }
            ];

            this.appPages = [
              {
                title: "Dashboard",
                url: "/members/dashboard",
                icon: "home-outline"
              },
              // {
              //   title: "Messages",
              //   url: "/members/message",
              //   icon: "mail-unread-outline"
              // }
            ];

            this.doctorPages = [
              {
                title: "Clinic",
                url: "/members/doctor/clinic",
                icon: "moon-outline"
              },
              {
                title: "Schedule",
                url: "/members/doctor/schedule",
                icon: "recording-outline"
              },
              {
                title: "Vacation",
                url: "/members/doctor/vacation",
                icon: "locate"
              },
              {
                title: "Change Password",
                url: "/members/doctor/password",
                icon: "key-outline"
              },
            ];

            if (analyticsAllowed) {
              this.doctorPages.push({
                title: "Analytics",
                url: "/members/doctor/analytics",
                icon: "stats-chart-outline"
              });
            }

            this.childPages = [
              {
                title: "Bookings",
                url: "/members/bookings",
                icon: "calendar-outline"
              },
              {
                title: "Notifications",
                url: "/members/notifications",
                icon: "notifications-outline"
              }
            ];
            this.loadPendingBookingsCount();
            this.loadUnreadNotificationCount();
            if (assistantAllowed) {
              this.appPages.push({
                title: "Personal Assistant",
                url: "/members/doctor/personal-assistant",
                icon: "wallet-outline"
              });
            }

            // Managers nav only when VacAdmin ticks AllowManager (nav visibility only;
            // existing manager accounts keep working when it is off).
            if (managerAllowed) {
              this.appPages.push({
                title: "Managers",
                url: "/members/doctor/manager",
                icon: "people-circle-outline"
              });
            }

            if (agentAllowed) {
              this.appPages.push({
                title: "Agent Module",
                icon: "people-outline",
                url: "/members/doctor/agent-module",
              });
            }

            this.appPages.push({
              title: "Brand Prices",
              icon: "pricetag-outline",
              url: "/members/doctor/brand-prices",
            });

            if (inventoryAllowed) {
              this.appPages.push({
                title: "Stock Management",
                icon: "cube-outline",
                url: "/members/doctor/stock-management",
              });
            }

            if (coldChainAllowed) {
              this.appPages.push({
                title: "Cold Chain",
                icon: "thermometer-outline",
                url: "/members/doctor/cold-chain",
              });
            }

            if (financialAllowed) {
              this.appPages.push({
                title: "Financial",
                icon: "bar-chart-outline",
                url: "/members/doctor/financial",
              });
            }
          } else {
            this.doctorPages = [
              {
                title: "Dashboard",
                url: "/members/dashboard",
                icon: "home-outline"
              },
              {
                title: "Clinic",
                url: "/members/doctor/clinic",
                icon: "moon-outline"
              },
              {
                title: "Change Password",
                url: "/members/doctor/password",
                icon: "key-outline"
              },
            ];
            this.appPages = [];
            this.childPages = [];

            if (agentAllowed) {
              this.appPages.push({
                title: "Agent Module",
                icon: "people-outline",
                url: "/members/doctor/agent-module",
              });
            }

            this.appPages.push({
              title: "Brand Prices",
              icon: "pricetag-outline",
              url: "/members/doctor/brand-prices",
            });

            if (inventoryAllowed) {
              this.appPages.push({
                title: "Stock Management",
                icon: "cube-outline",
                url: "/members/doctor/stock-management",
              });
            }

            if (coldChainAllowed) {
              this.appPages.push({
                title: "Cold Chain",
                icon: "thermometer-outline",
                url: "/members/doctor/cold-chain",
              });
            }

            if (financialAllowed) {
              this.appPages.push({
                title: "Financial",
                icon: "bar-chart-outline",
                url: "/members/doctor/financial",
              });
            }
          }
        }
          // Agent referrals waiting to be registered. Shown to anyone under a doctor who has the
          // Agent Module on; who can actually register them is still decided by Add Patient itself.
          if (agentAllowed && !this.childPages.some((p: any) => p.url === "/members/referrals")) {
            // childPages is the menu list that carries count badges (Bookings, Notifications).
            this.childPages.push({
              title: "Referrals",
              icon: "person-add-outline",
              url: "/members/referrals",
            });
          }
          if (agentAllowed) {
            this.loadPendingReferralCount();
          }
          loading.dismiss();
        } else {
          loading.dismiss();
          this.toastService.create(res.Message, "danger");
        }
      },
      (err) => {
        loading.dismiss();
        this.toastService.create(err, "danger");
      }
    );
  }

  loadPendingBookingsCount() {
    const clinic = this.clinicService.OnlineClinic;
    if (!clinic || !clinic.Id) { return; }
    this.bookingService.getPendingCount(clinic.Id).subscribe(
      (res) => {
        if (res && res.IsSuccess) {
          this.pendingBookingsCount = res.ResponseData || 0;
        }
      },
      (err) => {}
    );
  }

  loadPendingReferralCount() {
    if (!this.DoctorId) { return; }
    this.referralService.getDoctorReferrals(this.DoctorId, "New").subscribe(
      (res) => {
        if (res && res.IsSuccess && res.ResponseData) {
          this.pendingReferralCount = (res.ResponseData.Items || []).length;
        }
      },
      (err) => {}
    );
  }

  loadUnreadNotificationCount() {
    if (!this.DoctorId) { return; }
    this.notificationService.getUnreadCount(this.DoctorId).subscribe(
      (res) => {
        if (res && res.IsSuccess) {
          this.unreadNotificationCount = res.ResponseData || 0;
        }
      },
      (err) => {}
    );
  }

  // Topbar clipboard badge count (spec: reflect assignments still needing PA attention,
  // not a lifetime total) — same active/actionable filter assignments.page.ts's own
  // stage() logic implies (new/given/invoiced only), and pa-assignment-tracking.page.ts's
  // "Active" status. GetByPA itself now also returns pendingHandover/completed rows
  // (kept visible until doctor cash-confirms), so this filter is what keeps the badge
  // meaning "still needs your action" rather than "still visible in the list".
  refreshPaAssignmentCount() {
    if (this.isManagerUser) {
      // Manager has no assignments "of their own" — count active assignments across
      // the clinics they're fenced to, same scoping GetForDoctor already applies when
      // requestingManagerId is sent.
      this.paService.getAssignmentsForDoctor(
        Number(this.DoctorId), undefined, undefined, 'Active', undefined, undefined,
        Number(this.user.ManagerId)
      ).subscribe(res => {
        if (res && res.IsSuccess) {
          this.paAssignmentCount = (res.ResponseData || []).length;
        }
      });
      return;
    }
    this.paService.getAssignments(Number(this.user.PAId)).subscribe(res => {
      if (res && res.IsSuccess) {
        this.paAssignmentCount = (res.ResponseData || []).filter((a: any) =>
          !a.IsCompleted && !a.IsCancelled &&
          a.AssignmentStatus !== 'Completed' && a.AssignmentStatus !== 'PendingHandover'
        ).length;
      }
    });
  }

  ionViewWillEnter() {
    if (this.isPaUser || this.isManagerUser) {
      this.refreshPaAssignmentCount();
      // Permission toggles a doctor makes for this PA/Manager are only picked up here,
      // not automatically pushed to an already-open session — this.appPages was
      // otherwise only ever built once, at login.
      this.getProfile(this.user.UserType);
    }
    if (this.DoctorId) {
      this.loadUnreadNotificationCount();
    }
  }

  clearStorage() {
    this.push.stop();
    this.featureAccess.reset();
    this.storage.clear();
    this.clinicService.clinics = null;
    this.clinicService.doctorId = null;
    this.clinicService.OnlineClinicId = null;
  }
}