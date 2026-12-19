import { NgModule } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { Routes, RouterModule } from "@angular/router";
import { IonicModule } from "@ionic/angular";
import { DoctorPage } from "./doctor.page";
import { FeatureGuard } from "src/app/guards/feature.guard";

const routes: Routes = [
  {
    path: "",
    component: DoctorPage
  },
  { 
    path: "clinic", 
    loadChildren: () => import('./clinic/clinic.module').then(m => m.ClinicPageModule) 
  },
  {
    path: "profile",
    loadChildren: () => import('./profile/profile.module').then(m => m.ProfilePageModule)
  },
  {
    path: "vacation",
    loadChildren: () => import('./vacation/vacation.module').then(m => m.VacationPageModule)
  },
  {
    path: "schedule",
    loadChildren: () => import('./schedule/schedule.module').then(m => m.SchedulePageModule)
  },
  {
    path: "password",
    loadChildren: () => import('./password/password.module').then(m => m.PasswordPageModule)
  },
  {
    path: "sms-setting",
    loadChildren: () => import('./sms-setting/sms-setting.module').then(m => m.SMSSettingPageModule)
  },
  {
    path: "email-setting",
    canActivate: [FeatureGuard],
    data: { feature: 'ownEmail' },
    loadChildren: () => import('./email-setting/email-setting.module').then(m => m.EmailSettingPageModule)
  },
  {
    path: "website-setting",
    canActivate: [FeatureGuard],
    data: { feature: 'ownWebsite' },
    loadChildren: () => import('./website-setting/website-setting.module').then(m => m.WebsiteSettingPageModule)
  },
  {
    path: "travel-quick-setting",
    loadChildren: () => import('./travel-quick-setting/travel-quick-setting.module').then(m => m.TravelQuickSettingPageModule)
  },
  {
    path: "custom-quick-setting",
    loadChildren: () => import('./custom-quick-setting/custom-quick-setting.module').then(m => m.CustomQuickSettingPageModule)
  },
  {
    path: "analytics",
    canActivate: [FeatureGuard],
    data: { feature: 'analytics' },
    loadChildren: () => import('./analytics/analytics.module').then(m => m.AnalyticsPageModule)
  },
  {
    path: "personal-assistant",
    canActivate: [FeatureGuard],
    data: { feature: 'assistant' },
    loadChildren: () => import('./personal-assistant/personal-assistant.module').then(m => m.PersonalAssistantPageModule)
  },
  {
    path: "manager",
    canActivate: [FeatureGuard],
    data: { feature: 'manager' },
    loadChildren: () => import('./manager/manager.module').then(m => m.ManagerPageModule)
  },
  {
    path: "financial",
    canActivate: [FeatureGuard],
    data: { feature: 'financial' },
    loadChildren: () => import('./financial/financial.module').then(m => m.FinancialPageModule)
  },
  {
    path: "brand-prices",
    loadChildren: () => import('./brand-prices/brand-prices.module').then(m => m.BrandPricesPageModule)
  },
  {
    path: "stock-management",
    canActivate: [FeatureGuard],
    data: { feature: 'inventory' },
    loadChildren: () => import('./stock-management/stock-management.module').then(m => m.StockManagementPageModule)
  },
  {
    path: "agent-module",
    canActivate: [FeatureGuard],
    data: { feature: 'agent' },
    loadChildren: () => import('./agent-module/agent-module.module').then(m => m.AgentModulePageModule)
  },
  {
    path: "payment-reconciliation",
    loadChildren: () => import('./payment-reconciliation/payment-reconciliation.module').then(m => m.PaymentReconciliationPageModule)
  },
  {
    path: "todays-route",
    loadChildren: () => import('./todays-route/todays-route.module').then(m => m.TodaysRoutePageModule)
  },
  {
    path: "pa-assignment-tracking",
    loadChildren: () => import('./pa-assignment-tracking/pa-assignment-tracking.module').then(m => m.PaAssignmentTrackingPageModule)
  },
  {
    path: "vaccine-education",
    loadChildren: () => import('./vaccine-education/vaccine-education.module').then(m => m.VaccineEducationPageModule)
  },
  {
    path: "assistant-km",
    loadChildren: () => import('./assistant-km/assistant-km.module').then(m => m.AssistantKmPageModule)
  },
  {
    path: "assistant-locations",
    loadChildren: () => import('./assistant-locations/assistant-locations.module').then(m => m.AssistantLocationsPageModule)
  },
  {
    path: "cold-chain",
    canActivate: [FeatureGuard],
    data: { feature: 'coldChain' },
    loadChildren: () => import('./cold-chain/cold-chain.module').then(m => m.ColdChainPageModule)
  }
];

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    RouterModule.forChild(routes)
  ],
  declarations: [DoctorPage]
})
export class DoctorPageModule {}
