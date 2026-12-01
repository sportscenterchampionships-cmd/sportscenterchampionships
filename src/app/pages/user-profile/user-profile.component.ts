import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnDestroy, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Player, SportCard } from '../../models/app.interface';
import { SportsSelectorComponent } from '../components/sports-selector/sports-selector.component';
import { BackButtonComponent } from '../../components/back-button/back-button.component';

export interface ProfileSubmissionPayload {
  profile: Player;
  selectedSports: SportCard[];
  avatarFile: File | null;
}

@Component({
  selector: 'app-user-profile',
  standalone: true,
  imports: [CommonModule, FormsModule, SportsSelectorComponent, BackButtonComponent],
  templateUrl: './user-profile.component.html',
  styleUrls: ['./user-profile.component.css'],
})
export class UserProfileComponent implements OnDestroy {
  private router = inject(Router);

  @Input() profile: Player = {
    id: '',
    name: '',
    email: '',
    password: '',
    phone: '',
    language: 'es',
    avatar_url: '',
    zone: '',
    city: '',
    position: '',
    birthdate: '',
    gender: '',
    notifications: true,
  };

  @Output() profileSubmitted = new EventEmitter<ProfileSubmissionPayload>();

  loading = false;
  avatarFile: File | null = null;
  previewUrl: string | null = null;
  selectedSports: SportCard[] = [];
  errorMessage: string | null = null;
  successMessage: string | null = null;

  get currentAvatarSrc(): string {
    return this.previewUrl || this.profile.avatar_url || 'assets/images/default-avatar.jpg';
  }

  onAvatarSelected(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) return;

    if (this.previewUrl) {
      URL.revokeObjectURL(this.previewUrl);
    }

    this.avatarFile = file;
    this.previewUrl = URL.createObjectURL(file);
  }

  onSportsSelected(sports: SportCard[]): void {
    this.selectedSports = sports;
  }

  saveProfile(): void {
    this.errorMessage = null;
    this.successMessage = null;

    if (!this.profile.name.trim() || !this.profile.email.trim()) {
      this.errorMessage = 'Completa al menos tu nombre y correo electrónico.';
      return;
    }

    this.loading = true;
    const payload: ProfileSubmissionPayload = {
      profile: {
        ...this.profile,
        name: this.profile.name.trim(),
        email: this.profile.email.trim(),
        city: (this.profile.city || '').trim(),
      },
      selectedSports: this.selectedSports,
      avatarFile: this.avatarFile,
    };

    this.profileSubmitted.emit(payload);
    this.loading = false;
    this.successMessage = 'Perfil preparado correctamente.';
  }

  ngOnDestroy(): void {
    if (this.previewUrl) {
      URL.revokeObjectURL(this.previewUrl);
    }
  }
}
