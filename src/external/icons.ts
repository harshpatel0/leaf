import {
  Activity, AlarmClock, Archive, ArrowDown, ArrowUp, BatteryFull, Bell, BookOpen, Box, Calendar, Camera, Car, ChartLine, Check, CircleAlert, CircleCheck, Clock, Cloud,
  CloudRain, Coffee, Cpu, CreditCard, Database, DollarSign, DoorClosed, Download, Droplet, FileText, Film, Flag, Flame, Folder, Gamepad2, Gift, Globe, HardDrive, Heart, House,
  Image, Info, Key, Leaf, Lightbulb, List, Lock, LockOpen, Mail, MapPin, MessageCircle, Minus, Moon, Music, Package, Pause, Phone, Play, Plug, Plus, Power, Printer, RefreshCw,
  Router, Search, Send, Server, Settings, Shield, ShoppingCart, Smile, Star, Sun, Tag, Thermometer, Trash2, TriangleAlert, Truck, Tv, Upload, User, Users, Video, Wifi, WifiOff,
  Wind, Wrench, X, Zap, type LucideIcon,
} from 'lucide-react-native';

/** The icons a card can ask for by name (Lucide's own names). Listed one by one: taking them all would add every icon to the app. */
const ICONS: Record<string, LucideIcon> = {
  activity: Activity, 'alarm-clock': AlarmClock, archive: Archive, 'arrow-down': ArrowDown, 'arrow-up': ArrowUp, battery: BatteryFull, bell: Bell, book: BookOpen, box: Box,
  calendar: Calendar, camera: Camera, car: Car, chart: ChartLine, check: Check, alert: CircleAlert, 'circle-check': CircleCheck, clock: Clock, cloud: Cloud, rain: CloudRain,
  coffee: Coffee, cpu: Cpu, 'credit-card': CreditCard, database: Database, dollar: DollarSign, door: DoorClosed, download: Download, droplet: Droplet, file: FileText, film: Film,
  flag: Flag, flame: Flame, folder: Folder, game: Gamepad2, gift: Gift, globe: Globe, 'hard-drive': HardDrive, heart: Heart, house: House, image: Image, info: Info, key: Key,
  leaf: Leaf, lightbulb: Lightbulb, list: List, lock: Lock, 'lock-open': LockOpen, mail: Mail, 'map-pin': MapPin, message: MessageCircle, minus: Minus, moon: Moon, music: Music,
  package: Package, pause: Pause, phone: Phone, play: Play, plug: Plug, plus: Plus, power: Power, printer: Printer, refresh: RefreshCw, router: Router, search: Search, send: Send,
  server: Server, settings: Settings, shield: Shield, 'shopping-cart': ShoppingCart, smile: Smile, star: Star, sun: Sun, tag: Tag, thermometer: Thermometer, trash: Trash2,
  warning: TriangleAlert, truck: Truck, tv: Tv, upload: Upload, user: User, users: Users, video: Video, wifi: Wifi, 'wifi-off': WifiOff, wind: Wind, wrench: Wrench, x: X, zap: Zap,
};

export const iconNames = Object.keys(ICONS);

export const DEFAULT_ICON: LucideIcon = Globe;

export function iconNamed(name: string | null | undefined): LucideIcon {
  return name && Object.hasOwn(ICONS, name) ? ICONS[name] : DEFAULT_ICON;
}
