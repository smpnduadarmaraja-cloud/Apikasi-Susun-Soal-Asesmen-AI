import React from 'react';
import { formatFriendlyError } from '../lib/firebase';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): State {
    return {
      hasError: true,
      message: formatFriendlyError(error),
    };
  }

  componentDidCatch(error: unknown) {
    console.error('Terjadi kesalahan pada aplikasi:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F9FC] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#DCE3EC] rounded-xl p-8">
            <p className="text-xs font-medium text-[#1E40AF] mb-2">SMP Negeri 2 Darmaraja</p>
            <h1 className="text-xl font-semibold text-[#0B1F3A] mb-3">
              Terjadi Gangguan Saat Memuat Halaman
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed mb-6">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 text-sm font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132D52] transition-colors"
            >
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
