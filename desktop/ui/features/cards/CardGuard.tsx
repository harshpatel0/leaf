import { Component, type ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';

import { Surface } from '@/ui/Surface';

/** A card that can't be drawn here says so, and leaves the others alone. `retry` changes when its data does. */
export class CardGuard extends Component<{ title: string; retry: unknown; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(before: { retry: unknown }) {
    if (this.state.failed && before.retry !== this.props.retry) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Surface material="card" radius={26} style={styles.card}>
        <Text style={styles.text}>{`${this.props.title} can’t be shown here yet. It’s fine on your phone.`}</Text>
      </Surface>
    );
  }
}

const styles = StyleSheet.create({ card: { padding: 20 }, text: { color: '#888', fontSize: 15 } });
