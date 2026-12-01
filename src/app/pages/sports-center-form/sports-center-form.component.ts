import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SportCenter } from '../../models/app.interface';
import { BackButtonComponent } from '../../components/back-button/back-button.component';

@Component({
  selector: 'app-sports-center-form',
  standalone: true,
  imports: [CommonModule, FormsModule, BackButtonComponent],
  templateUrl: './sports-center-form.component.html',
  styleUrls: ['./sports-center-form.component.css'],
})
export class SportsCenterFormComponent {
  @Input() center: SportCenter = {
    name: '',
    google_maps_url: '',
    address: '',
    city: '',
    phone: '',
    website: '',
  };

  @Output() centerSaved = new EventEmitter<SportCenter>();

  saving = false;
  savedMessage: string | null = null;
  errorMessage: string | null = null;

  submit(): void {
    this.errorMessage = null;
    this.savedMessage = null;

    const trimmedName = (this.center.name || '').trim();
    if (!trimmedName) {
      this.errorMessage = 'El nombre del centro deportivo es obligatorio.';
      return;
    }

    this.saving = true;
    const payload: SportCenter = {
      ...this.center,
      name: trimmedName,
      google_maps_url: (this.center.google_maps_url || '').trim() || '',
      address: (this.center.address || '').trim() || '',
      city: (this.center.city || '').trim() || '',
      phone: (this.center.phone || '').trim() || '',
      website: (this.center.website || '').trim() || '',
    };

    this.center = payload;
    this.centerSaved.emit(payload);
    this.saving = false;
    this.savedMessage = 'Datos del centro deportivo preparados correctamente.';
  }
}
