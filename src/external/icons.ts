import {
  Activity, AlarmClock, Apple, Archive, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Baby, Bath, BatteryFull, Bed, Beer, Bell, Bike, Bluetooth, BookOpen, Bookmark, Bot,
  Box, Briefcase, Bug, Bus, Calendar, Camera, Car, Cat, ChartColumn, ChartLine, ChartPie, Check, CircleAlert, CircleCheck, CircleParking, CircleQuestionMark, Clock,
  Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, CodeXml, Coffee, Compass, Copy, Cpu, CreditCard, Crown, Database, Dog, DollarSign, DoorClosed,
  Download, Droplet, Dumbbell, Egg, Eye, Fan, FileText, Film, Flag, Flame, Flower2, Folder, Footprints, Fuel, Gamepad2, Gift, GitBranch, Globe, GraduationCap, Hammer,
  HardDrive, Headphones, Heart, Heater, Hourglass, House, Image, Inbox, Info, Key, Keyboard, Lamp, Laptop, LayoutGrid, Leaf, Lightbulb, Link, List, ListFilter, Lock,
  LockOpen, Mail, Map as MapIcon, MapPin, MessageCircle, Mic, Minus, Monitor, Moon, Music, Navigation, Newspaper, Package, Paintbrush, Pause, Pencil, Percent, Phone,
  PiggyBank, Pill, Pizza, Plane, Play, Plug, Plus, Power, Printer, Radio, Receipt, Recycle, RefreshCw, Repeat, Router, Ruler, Scale, Scissors, Search, Send, Server, Share2,
  Settings, Shield, Ship, ShoppingCart, Signal, SkipBack, SkipForward, Smartphone, Smile, Snowflake, Sofa, Sparkles, Speaker, Star, Stethoscope, Store, Sun, Sunrise,
  Sunset, Tag, Target, Terminal, Thermometer, ThumbsUp, Ticket, Timer, TrainFront, Trash2, TreePine, TrendingDown, TrendingUp, TriangleAlert, Trophy, Truck, Tv, Umbrella,
  Upload, User, Users, Utensils, Video, Volume2, VolumeX, Wallet, Watch, Wifi, WifiOff, Wind, Wrench, X, Zap, type LucideIcon,
} from 'lucide-react-native';

import { iconList } from '@/external/iconList';

/** The icons a card can ask for by name (Lucide's own names). Listed one by one: taking them all would add every icon to the app. */
const ICONS: Record<(typeof iconList)[number], LucideIcon> = {
  activity: Activity, 'alarm-clock': AlarmClock, alert: CircleAlert, apple: Apple, archive: Archive, 'arrow-down': ArrowDown, 'arrow-left': ArrowLeft,
  'arrow-right': ArrowRight, 'arrow-up': ArrowUp, baby: Baby, back: SkipBack, bars: ChartColumn, bath: Bath, battery: BatteryFull, bed: Bed, beer: Beer, bell: Bell,
  bike: Bike, bluetooth: Bluetooth, book: BookOpen, bookmark: Bookmark, bot: Bot, box: Box, briefcase: Briefcase, bug: Bug, bus: Bus, calendar: Calendar, camera: Camera,
  car: Car, cat: Cat, chart: ChartLine, check: Check, 'circle-check': CircleCheck, clock: Clock, cloud: Cloud, 'cloud-sun': CloudSun, code: CodeXml, coffee: Coffee,
  compass: Compass, copy: Copy, cpu: Cpu, 'credit-card': CreditCard, crown: Crown, database: Database, dog: Dog, dollar: DollarSign, door: DoorClosed, download: Download,
  droplet: Droplet, dumbbell: Dumbbell, edit: Pencil, egg: Egg, eye: Eye, fan: Fan, file: FileText, film: Film, filter: ListFilter, flag: Flag, flame: Flame,
  flower: Flower2, fog: CloudFog, folder: Folder, footprints: Footprints, fuel: Fuel, game: Gamepad2, gift: Gift, git: GitBranch, globe: Globe, grid: LayoutGrid,
  hammer: Hammer, 'hard-drive': HardDrive, headphones: Headphones, heart: Heart, heater: Heater, hourglass: Hourglass, house: House, image: Image, inbox: Inbox,
  info: Info, key: Key, keyboard: Keyboard, lamp: Lamp, laptop: Laptop, leaf: Leaf, lightbulb: Lightbulb, lightning: CloudLightning, link: Link, list: List, lock: Lock,
  'lock-open': LockOpen, mail: Mail, map: MapIcon, 'map-pin': MapPin, message: MessageCircle, mic: Mic, minus: Minus, monitor: Monitor, moon: Moon, music: Music,
  mute: VolumeX, navigation: Navigation, newspaper: Newspaper, package: Package, paint: Paintbrush, parking: CircleParking, pause: Pause, percent: Percent, phone: Phone,
  pie: ChartPie, piggy: PiggyBank, pill: Pill, pizza: Pizza, plane: Plane, play: Play, plug: Plug, plus: Plus, power: Power, printer: Printer,
  question: CircleQuestionMark, radio: Radio, rain: CloudRain, receipt: Receipt, recycle: Recycle, refresh: RefreshCw, repeat: Repeat, router: Router, ruler: Ruler,
  scale: Scale, school: GraduationCap, scissors: Scissors, search: Search, send: Send, server: Server, settings: Settings, share: Share2, shield: Shield, ship: Ship,
  'shopping-cart': ShoppingCart, signal: Signal, skip: SkipForward, smartphone: Smartphone, smile: Smile, snow: CloudSnow, snowflake: Snowflake, sofa: Sofa,
  sparkles: Sparkles, speaker: Speaker, star: Star, stethoscope: Stethoscope, store: Store, sun: Sun, sunrise: Sunrise, sunset: Sunset, tag: Tag, target: Target,
  terminal: Terminal, thermometer: Thermometer, thumbs: ThumbsUp, ticket: Ticket, timer: Timer, train: TrainFront, trash: Trash2, tree: TreePine,
  'trending-down': TrendingDown, 'trending-up': TrendingUp, trophy: Trophy, truck: Truck, tv: Tv, umbrella: Umbrella, upload: Upload, user: User, users: Users,
  utensils: Utensils, video: Video, volume: Volume2, wallet: Wallet, warning: TriangleAlert, watch: Watch, wifi: Wifi, 'wifi-off': WifiOff, wind: Wind, wrench: Wrench,
  x: X, zap: Zap,
};

export const DEFAULT_ICON: LucideIcon = Globe;

export function iconNamed(name: string | null | undefined): LucideIcon {
  return name && Object.hasOwn(ICONS, name) ? ICONS[name as (typeof iconList)[number]] : DEFAULT_ICON;
}
