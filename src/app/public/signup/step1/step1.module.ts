import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { AuthUiModule } from '../../auth-ui/auth-ui.module';
import { Step1Page } from './step1.page';

@NgModule({
  imports: [AuthUiModule, RouterModule.forChild([{ path: '', component: Step1Page }])],
  declarations: [Step1Page]
})
export class Step1PageModule {}
