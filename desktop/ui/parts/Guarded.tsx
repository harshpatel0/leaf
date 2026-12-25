import { Component, type ReactNode } from 'react';

/** Something that can't be drawn is left out, without taking everything else in the window along. `retry`: when this changes, it's tried again. */
export class Guarded extends Component<{ retry?: unknown; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(before: { retry?: unknown }) {
    if (this.state.failed && before.retry !== this.props.retry) this.setState({ failed: false });
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
