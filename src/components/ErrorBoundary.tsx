import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('App crashed:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
          <div className="bg-white border border-gray-200 rounded-2xl shadow-lg max-w-md w-full p-8 text-center">
            <div className="inline-flex items-center justify-center w-14 h-14 bg-red-50 rounded-2xl mb-4">
              <span className="text-2xl font-bold text-red-600">!</span>
            </div>
            <h1 className="text-lg font-bold text-gray-800 mb-2">Something went wrong</h1>
            <p className="text-sm text-gray-500 mb-4">
              The app hit an unexpected error. Try reloading the page — your saved
              receipts are safe in the database.
            </p>
            <p className="text-xs text-gray-400 bg-gray-50 rounded-lg px-3 py-2 mb-5 break-words text-left">
              {this.state.error.message}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="w-full bg-red-600 hover:bg-red-700 text-white font-semibold px-5 py-3 rounded-xl text-sm transition"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
