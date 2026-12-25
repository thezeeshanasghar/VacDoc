import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { AuthUiModule } from '../../auth-ui/auth-ui.module';
import { FirstClinicPage } from './first-clinic.page';

@NgModule({
  imports: [AuthUiModule, RouterModule.forChild([{ path: '', component: FirstClinicPage }])],
  declarations: [FirstClinicPage]
})
export class FirstClinicPageModule {}
