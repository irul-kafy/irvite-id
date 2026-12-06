import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
  ArrayMaxSize,
  Equals,
} from 'class-validator';

export enum FontEnum {
  INTER = 'INTER',
  PLAYFAIR_DISPLAY = 'PLAYFAIR_DISPLAY',
  LORA = 'LORA',
  MONTSERRAT = 'MONTSERRAT',
}

export enum SectionIdEnum {
  hero = 'hero',
  greeting = 'greeting',
  eventDetails = 'eventDetails',
  countdown = 'countdown',
  gallery = 'gallery',
  location = 'location',
  rsvp = 'rsvp',
  guestQr = 'guestQr',
  closing = 'closing',
}

export enum SectionVariantEnum {
  default = 'default',
}

export class ThemeConfigDto {
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/, {
    message: 'Color must be a valid 6-digit hex code, e.g., #111827',
  })
  primaryColor: string;

  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  secondaryColor: string;

  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  backgroundColor: string;

  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  textColor: string;
}

export class TypographyConfigDto {
  @IsEnum(FontEnum)
  headingFont: FontEnum;

  @IsEnum(FontEnum)
  bodyFont: FontEnum;
}

export class SectionConfigDto {
  @IsEnum(SectionIdEnum)
  id: SectionIdEnum;

  @IsBoolean()
  enabled: boolean;

  @IsInt()
  order: number;

  @IsEnum(SectionVariantEnum)
  variant: SectionVariantEnum;
}

export class TemplateLayoutConfigDto {
  @IsOptional()
  @IsIn(['full', 'arch', 'card'])
  coverStyle?: 'full' | 'arch' | 'card';

  @IsOptional()
  @IsIn(['solid', 'glass', 'outline'])
  cardStyle?: 'solid' | 'glass' | 'outline';

  @IsOptional()
  @IsIn(['sharp', 'soft', 'rounded'])
  cornerRadius?: 'sharp' | 'soft' | 'rounded';

  @IsOptional()
  @IsIn(['arch', 'circle', 'oval', 'rounded'])
  photoFrame?: 'arch' | 'circle' | 'oval' | 'rounded';

  @IsOptional()
  @IsIn(['grid', 'masonry', 'carousel'])
  galleryStyle?: 'grid' | 'masonry' | 'carousel';

  @IsOptional()
  @IsIn(['line', 'diamond', 'wave', 'none'])
  sectionDivider?: 'line' | 'diamond' | 'wave' | 'none';

  @IsOptional()
  @IsIn(['dark', 'light'])
  bgOverlayTone?: 'dark' | 'light';

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(0.85)
  bgOverlayOpacity?: number;

  @IsOptional()
  @IsIn(['floating-pill', 'docked', 'dots', 'none'])
  navbarStyle?: 'floating-pill' | 'docked' | 'dots' | 'none';
}

export class TemplateEntranceConfigDto {
  @IsOptional()
  @IsIn(['slide-up', 'fade-zoom', 'split-curtain'])
  coverTransition?: 'slide-up' | 'fade-zoom' | 'split-curtain';

  @IsOptional()
  @IsIn(['fade-up', 'scale-in', 'slide-alternate', 'blur-reveal', 'none'])
  sectionReveal?: 'fade-up' | 'scale-in' | 'slide-alternate' | 'blur-reveal' | 'none';

  @IsOptional()
  @IsIn(['fast', 'normal', 'elegant'])
  speed?: 'fast' | 'normal' | 'elegant';
}

export class TemplateBackgroundMediaDto {
  @IsOptional()
  @IsIn(['color', 'image', 'video'])
  type?: 'color' | 'image' | 'video';

  @IsOptional()
  @IsIn(['cover', 'page'])
  scope?: 'cover' | 'page';

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(7)
  posterAssetOrder?: number;
}

export class TemplateCatalogMetaDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(140)
  tagline?: string;

  @IsOptional()
  @IsIn(['id', 'en'])
  language?: 'id' | 'en';
}

export class AnimatedLayerConfigDto {
  @IsString()
  @MaxLength(40)
  id: string;

  @IsInt()
  @Min(0)
  @Max(7)
  assetOrder: number;

  @IsString()
  @MaxLength(60)
  label: string;

  @IsIn(['cover', 'hero', 'floating'])
  scope: 'cover' | 'hero' | 'floating';

  @IsNumber()
  @Min(0)
  @Max(100)
  x: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  y: number;

  @IsNumber()
  @Min(5)
  @Max(100)
  width: number;

  @IsInt()
  @Min(1)
  @Max(10)
  zIndex: number;

  @IsNumber()
  @Min(0.1)
  @Max(1)
  opacity: number;

  @IsOptional()
  @IsIn(['fade-in', 'zoom-in', 'slide-up', 'none'])
  enterAnimation?: 'fade-in' | 'zoom-in' | 'slide-up' | 'none';

  @IsIn(['none', 'float-slow', 'float-reverse', 'fly-across', 'sway-gentle', 'pulse-glow'])
  animation: 'none' | 'float-slow' | 'float-reverse' | 'fly-across' | 'sway-gentle' | 'pulse-glow';

  @IsNumber()
  @Min(2)
  @Max(20)
  durationSec: number;

  @IsOptional()
  @IsBoolean()
  parallax?: boolean;

  @IsOptional()
  @IsBoolean()
  hidden?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  rotation?: number;

  @IsOptional()
  @IsBoolean()
  flipX?: boolean;

  @IsOptional()
  @IsBoolean()
  flipY?: boolean;

  @IsOptional()
  @IsIn(['none', 'arch', 'circle', 'square'])
  frameShape?: 'none' | 'arch' | 'circle' | 'square';

  @IsOptional()
  @IsIn(['none', 'glow', 'drop', 'float', 'outline', 'hard'])
  shadow?: 'none' | 'glow' | 'drop' | 'float' | 'outline' | 'hard';

  @IsOptional()
  @IsIn(['none', 'shadow', 'lift', 'hollow', 'outline', 'echo', 'neon', 'bg'])
  textEffect?: 'none' | 'shadow' | 'lift' | 'hollow' | 'outline' | 'echo' | 'neon' | 'bg';

  @IsOptional()
  @IsIn(['free', 'flow', 'sticky'])
  positionMode?: 'free' | 'flow' | 'sticky';

  @IsOptional()
  @IsBoolean()
  locked?: boolean;

  @IsOptional()
  @IsIn(['off', 'open', 'scroll'])
  enterTrigger?: 'off' | 'open' | 'scroll';

  @IsOptional()
  @IsIn(['none', 'fadeIn', 'fadeInUp', 'fadeInDown', 'fadeInLeft', 'fadeInRight', 'zoomIn', 'rollIn', 'backInUp'])
  enterEffect?: 'none' | 'fadeIn' | 'fadeInUp' | 'fadeInDown' | 'fadeInLeft' | 'fadeInRight' | 'zoomIn' | 'rollIn' | 'backInUp';

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(5)
  enterDelaySec?: number;

  @IsOptional()
  @IsBoolean()
  infiniteAnimation?: boolean;
}

export class TemplateSampleDataDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  partnerOneName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  partnerTwoName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  eventDateLabel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  locationLabel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  introText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  closingText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  musicLabel?: string;
}

export class CanvasElementDto {
  @IsString()
  @MaxLength(64)
  id: string;

  @IsIn(['text', 'photoFrame', 'button', 'divider', 'ornament', 'widget'])
  kind: 'text' | 'photoFrame' | 'button' | 'divider' | 'ornament' | 'widget';

  @IsString()
  @MaxLength(80)
  label: string;

  @IsIn(['cover', 'page'])
  scope: 'cover' | 'page';

  @IsOptional()
  @IsIn(['free', 'flow', 'sticky'])
  positionMode?: 'free' | 'flow' | 'sticky';

  @IsNumber()
  @Min(-20)
  @Max(120)
  x: number;

  @IsNumber()
  @Min(-20)
  @Max(120)
  y: number;

  @IsNumber()
  @Min(5)
  @Max(100)
  width: number;

  @IsInt()
  @Min(1)
  @Max(30)
  zIndex: number;

  @IsNumber()
  @Min(0.1)
  @Max(1)
  opacity: number;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  rotation?: number;

  @IsOptional()
  @IsBoolean()
  flipX?: boolean;

  @IsOptional()
  @IsBoolean()
  flipY?: boolean;

  @IsOptional()
  @IsBoolean()
  hidden?: boolean;

  @IsOptional()
  @IsBoolean()
  locked?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  text?: string;

  @IsOptional()
  @IsIn(['none', 'coupleTitle', 'eventDate', 'guestName', 'introText', 'closingText'])
  bindingKey?: 'none' | 'coupleTitle' | 'eventDate' | 'guestName' | 'introText' | 'closingText';

  @IsOptional()
  @IsIn(['eventDetails', 'countdown', 'gallery', 'rsvpQr', 'gift', 'wishes'])
  widgetKey?: 'eventDetails' | 'countdown' | 'gallery' | 'rsvpQr' | 'gift' | 'wishes';

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(7)
  assetOrder?: number;

  @IsOptional()
  @IsIn(['open-cover', 'scroll-rsvp', 'scroll-map', 'none'])
  buttonAction?: 'open-cover' | 'scroll-rsvp' | 'scroll-map' | 'none';

  @IsOptional()
  @IsIn(['heading', 'body', 'INTER', 'PLAYFAIR_DISPLAY', 'LORA', 'MONTSERRAT'])
  fontFamily?: 'heading' | 'body' | 'INTER' | 'PLAYFAIR_DISPLAY' | 'LORA' | 'MONTSERRAT';

  @IsOptional()
  @IsNumber()
  @Min(10)
  @Max(72)
  fontSizePx?: number;

  @IsOptional()
  @IsIn(['normal', 'medium', 'semibold', 'bold'])
  fontWeight?: 'normal' | 'medium' | 'semibold' | 'bold';

  @IsOptional()
  @IsIn(['normal', 'italic'])
  fontStyle?: 'normal' | 'italic';

  @IsOptional()
  @IsIn(['left', 'center', 'right'])
  textAlign?: 'left' | 'center' | 'right';

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  color?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  bgColor?: string;

  @IsOptional()
  @IsIn(['none', 'shadow', 'lift', 'hollow', 'outline', 'echo', 'neon', 'bg'])
  textEffect?: 'none' | 'shadow' | 'lift' | 'hollow' | 'outline' | 'echo' | 'neon' | 'bg';

  @IsOptional()
  @IsIn(['none', 'arch', 'circle', 'square'])
  frameShape?: 'none' | 'arch' | 'circle' | 'square';

  @IsOptional()
  @IsIn(['none', 'glow', 'drop', 'float', 'outline', 'hard'])
  shadow?: 'none' | 'glow' | 'drop' | 'float' | 'outline' | 'hard';

  @IsOptional()
  @IsIn(['off', 'open', 'scroll'])
  enterTrigger?: 'off' | 'open' | 'scroll';

  @IsOptional()
  @IsIn(['none', 'fadeIn', 'fadeInUp', 'fadeInDown', 'fadeInLeft', 'fadeInRight', 'zoomIn', 'rollIn', 'backInUp'])
  enterEffect?: 'none' | 'fadeIn' | 'fadeInUp' | 'fadeInDown' | 'fadeInLeft' | 'fadeInRight' | 'zoomIn' | 'rollIn' | 'backInUp';

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(5)
  enterDelaySec?: number;

  @IsOptional()
  @IsIn(['none', 'float-slow', 'float-reverse', 'fly-across', 'sway-gentle', 'pulse-glow'])
  animation?: 'none' | 'float-slow' | 'float-reverse' | 'fly-across' | 'sway-gentle' | 'pulse-glow';

  @IsOptional()
  @IsNumber()
  @Min(2)
  @Max(20)
  durationSec?: number;
}

export class TemplateConfigDto {
  @IsInt()
  @Equals(1)
  version: number;

  @ValidateNested()
  @Type(() => ThemeConfigDto)
  theme: ThemeConfigDto;

  @ValidateNested()
  @Type(() => TypographyConfigDto)
  typography: TypographyConfigDto;

  @IsArray()
  @ArrayMaxSize(9)
  @ValidateNested({ each: true })
  @Type(() => SectionConfigDto)
  sections: SectionConfigDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => TemplateLayoutConfigDto)
  layout?: TemplateLayoutConfigDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => TemplateEntranceConfigDto)
  entrance?: TemplateEntranceConfigDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => TemplateBackgroundMediaDto)
  backgroundMedia?: TemplateBackgroundMediaDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => TemplateCatalogMetaDto)
  catalogMeta?: TemplateCatalogMetaDto;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => AnimatedLayerConfigDto)
  animatedLayers?: AnimatedLayerConfigDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => CanvasElementDto)
  canvasElements?: CanvasElementDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => TemplateSampleDataDto)
  sampleData?: TemplateSampleDataDto;
}
