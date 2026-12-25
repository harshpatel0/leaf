import { Sparkles } from 'lucide-react-native';

import { IconButton } from '../../parts/IconButton';

import { useAssistant } from '.';

export function AskButton() {
  return <IconButton bare Icon={Sparkles} label="Ask Leaf Assistant (Ctrl+K)" onPress={() => useAssistant.setState({ open: true })} />;
}
