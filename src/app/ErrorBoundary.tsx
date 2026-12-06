import { Component, type ErrorInfo, type ReactNode } from "react";

/* 渲染层真崩了也要把话说出来：否则开屏盖着，用户只看到「一直在开屏」。 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[aurora] render failed", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash">
        <h1>界面没能渲染出来</h1>
        <pre>{String(this.state.error?.stack || this.state.error)}</pre>
      </div>
    );
  }
}
