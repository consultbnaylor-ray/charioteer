import * as Haptics from 'expo-haptics';
import { createContext, useContext, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type AccessibilityRole,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, FeGaussianBlur, FeMerge, FeMergeNode, Filter, G, Path, Rect } from 'react-native-svg';

import type { Verification } from '@/data/types';
import { requestBadgeText } from '@/domain/connections';
import { HELMET_ASPECT, HELMET_D, HELMET_VIEWBOX } from '@/ui/helmet';
import {
  IRONFIRE_F_BAR,
  IRONFIRE_F_BAR_VIEW,
  IRONFIRE_F_GLOW,
  IRONFIRE_WORDMARK_ASPECT,
  IRONFIRE_WORDMARK_DARK,
  IRONFIRE_WORDMARK_LETTERS,
  IRONFIRE_WORDMARK_LIGHT,
  IRONFIRE_WORDMARK_TRANSFORM,
  IRONFIRE_WORDMARK_VIEWBOX,
} from '@/ui/ironfireWordmark';
import { DismissKeyboard, dismissKeyboard, dismissKeyboardOnAction, inputScrollProps, KeyboardDoneBar, KeyboardForm, keyboardAccessoryId, useKeyboardField, useKeyboardOffset } from '@/ui/keyboard';
import { topSafeInset } from '@/ui/safeArea';
import { FaintGrid, HudCorners } from '@/ui/gridChrome';
import { rangeChipColors, statsToneColors } from '@/ui/statsPalette';
import { radius, stroke, useAppTheme, type Scheme } from '@/ui/theme';

type Variant = 'hero' | 'display' | 'title' | 'body' | 'muted' | 'label';

export function T({
  variant = 'body',
  style,
  children,
  numberOfLines,
  adjustsFontSizeToFit,
  minimumFontScale,
  maxFontSizeMultiplier = 2,
  accessibilityRole,
}: {
  variant?: Variant;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
  numberOfLines?: number;
  adjustsFontSizeToFit?: boolean;
  minimumFontScale?: number;
  /** Caps the system text size. The sober ring passes 1 and applies Dynamic Type itself. */
  maxFontSizeMultiplier?: number;
  accessibilityRole?: AccessibilityRole;
}) {
  const theme = useAppTheme();
  const size = theme.scale;
  const styles: Record<Variant, TextStyle> = {
    hero: { fontFamily: theme.font.display, fontSize: 64 * size, lineHeight: 72 * size, color: theme.colors.ink, letterSpacing: -0.5 },
    display: { fontFamily: theme.font.display, fontSize: 34 * size, lineHeight: 40 * size, color: theme.colors.ink, letterSpacing: 0.2 },
    title: { fontFamily: theme.font.display, fontSize: 24 * size, lineHeight: 30 * size, color: theme.colors.ink, letterSpacing: 0.2 },
    body: { fontFamily: theme.font.body, fontSize: 17 * size, lineHeight: 25 * size, color: theme.colors.ink },
    muted: { fontFamily: theme.font.body, fontSize: 15 * size, lineHeight: 22 * size, color: theme.colors.muted },
    label: {
      fontFamily: theme.font.bodyStrong,
      fontSize: 12 * size,
      lineHeight: 16 * size,
      color: theme.colors.muted,
      letterSpacing: 1.2,
      textTransform: 'uppercase',
    },
  };
  return (
    <Text accessibilityRole={accessibilityRole} maxFontSizeMultiplier={maxFontSizeMultiplier} numberOfLines={numberOfLines} adjustsFontSizeToFit={adjustsFontSizeToFit} minimumFontScale={minimumFontScale} style={[styles[variant], style]}>
      {children}
    </Text>
  );
}

export function Wordmark({ size = 22 }: { size?: number }) {
  const theme = useAppTheme();
  const glowId = useId().replace(/:/g, '');
  const height = size * theme.scale;
  const width = height * IRONFIRE_WORDMARK_ASPECT;
  const colors = theme.scheme === 'dark' ? IRONFIRE_WORDMARK_DARK : IRONFIRE_WORDMARK_LIGHT;
  return (
    <Svg
      width={width}
      height={height}
      viewBox={IRONFIRE_WORDMARK_VIEWBOX}
      accessibilityRole="image"
      accessibilityLabel="IronFire"
      style={{ flexShrink: 1 }}
    >
      {colors.glow ? (
        <Defs>
          <Filter id={glowId} x="-40%" y="-250%" width="180%" height="600%">
            <FeGaussianBlur in="SourceGraphic" stdDeviation={IRONFIRE_F_GLOW} result="wide" />
            <FeGaussianBlur in="SourceGraphic" stdDeviation={IRONFIRE_F_GLOW * 0.375} result="tight" />
            <FeMerge>
              <FeMergeNode in="wide" />
              <FeMergeNode in="tight" />
              <FeMergeNode in="SourceGraphic" />
            </FeMerge>
          </Filter>
        </Defs>
      ) : null}
      {colors.glow ? (
        <Rect
          x={IRONFIRE_F_BAR_VIEW.x}
          y={IRONFIRE_F_BAR_VIEW.y}
          width={IRONFIRE_F_BAR_VIEW.width}
          height={IRONFIRE_F_BAR_VIEW.height}
          fill={colors.bar}
          filter={`url(#${glowId})`}
        />
      ) : null}
      <G transform={IRONFIRE_WORDMARK_TRANSFORM}>
        {IRONFIRE_WORDMARK_LETTERS.map((letter) => (
          <Path key={`${letter.char}-${letter.x}`} d={letter.d} transform={`translate(${letter.x} 0)`} fill={colors.word} />
        ))}
        <Rect x={IRONFIRE_F_BAR.x} y={IRONFIRE_F_BAR.y} width={IRONFIRE_F_BAR.width} height={IRONFIRE_F_BAR.height} fill={colors.bar} />
      </G>
    </Svg>
  );
}

export function Mark({ size = 36 }: { size?: number }) {
  const theme = useAppTheme();
  const width = size;
  const height = size / HELMET_ASPECT;
  return (
    <Svg width={width} height={height} viewBox={HELMET_VIEWBOX} accessibilityRole="image" accessibilityLabel="Winged helmet">
      <Path d={HELMET_D} fill={theme.colors.ink} fillRule="nonzero" />
    </Svg>
  );
}

/** The tab shell already pads the status bar and the home indicator. Full-screen routes do not. */
const ShellInsetContext = createContext({ topHandled: false, bottomHandled: false });

export type ScreenScrollHandle = {
  scrollRef: RefObject<ScrollView | null>;
  innerRef: RefObject<View | null>;
  height: number;
  offset: number;
  /** While a finger is on the map, the page must not take that pinch or tap. */
  setScrollEnabled?: (enabled: boolean) => void;
};

const ScreenScrollContext = createContext<RefObject<ScreenScrollHandle> | null>(null);

export function useScreenScroller() {
  return useContext(ScreenScrollContext);
}

export function ShellInsetProvider({
  top,
  bottom,
  children,
}: {
  top?: boolean;
  bottom?: boolean;
  children: ReactNode;
}) {
  return (
    <ShellInsetContext.Provider value={{ topHandled: Boolean(top), bottomHandled: Boolean(bottom) }}>
      {children}
    </ShellInsetContext.Provider>
  );
}

export function Screen({
  children,
  eyebrow,
  title,
  intro,
  footer,
  banner,
  titleStyle,
  introStyle,
  refreshing,
  onRefresh,
  holdPlace,
}: {
  children: ReactNode;
  eyebrow?: string;
  title?: string;
  intro?: ReactNode;
  footer?: ReactNode;
  banner?: ReactNode;
  titleStyle?: StyleProp<TextStyle>;
  introStyle?: StyleProp<TextStyle>;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Keep the visible section still when content above it grows or shrinks. */
  holdPlace?: boolean;
}) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const shell = useContext(ShellInsetContext);
  const { hostRef, keyboardVerticalOffset, onKeyboardLayout } = useKeyboardOffset();
  const topInset = shell.topHandled ? 0 : topSafeInset(insets.top);
  const bottomInset = shell.bottomHandled ? 0 : insets.bottom;
  const scrollRef = useRef<ScrollView>(null);
  const innerRef = useRef<View>(null);
  const [pageScroll, setPageScroll] = useState(true);
  const scrollHandle = useRef<ScreenScrollHandle>({ scrollRef, innerRef, height: 0, offset: 0 });
  scrollHandle.current.setScrollEnabled = setPageScroll;
  return (
      <View ref={hostRef} style={{ flex: 1, backgroundColor: theme.colors.bg }} onLayout={onKeyboardLayout}>
      <FaintGrid />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={keyboardVerticalOffset}
      >
      <ScreenScrollContext.Provider value={scrollHandle}>
      <View style={{ flex: 1, paddingTop: topInset }}>
        {banner ? <DismissKeyboard style={[styles.page, { paddingBottom: 0 }]}>{banner}</DismissKeyboard> : null}
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          scrollEnabled={pageScroll}
          innerViewRef={innerRef as RefObject<View>}
          {...inputScrollProps}
          automaticallyAdjustKeyboardInsets
          maintainVisibleContentPosition={holdPlace ? { minIndexForVisible: 0 } : undefined}
          onScroll={(event) => {
            scrollHandle.current.offset = event.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
          onLayout={(event) => {
            scrollHandle.current.height = event.nativeEvent.layout.height;
          }}
          contentContainerStyle={[
            styles.page,
            { paddingBottom: 40 + bottomInset + (footer ? 24 : 0) },
          ]}
          contentInsetAdjustmentBehavior="never"
          nestedScrollEnabled
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={Boolean(refreshing)}
                onRefresh={onRefresh}
                tintColor={theme.colors.ink}
                colors={[theme.colors.ink]}
              />
            ) : undefined
          }
        >
          <DismissKeyboard style={{ flexGrow: 1 }}>
            {eyebrow ? <T variant="label">{eyebrow}</T> : null}
            {title ? <T variant="display" style={[{ marginTop: eyebrow ? 6 : 0 }, titleStyle]}>{title}</T> : null}
            {typeof intro === 'string' && intro ? <T variant="muted" style={[{ marginTop: 8 }, introStyle]}>{intro}</T> : null}
            {intro && typeof intro !== 'string' ? <View style={{ marginTop: 8 }}>{intro}</View> : null}
            <KeyboardForm>
              <View style={{ marginTop: title || intro ? 22 : 0, gap: 14 }}>{children}</View>
            </KeyboardForm>
          </DismissKeyboard>
        </ScrollView>
        {footer ? (
          <DismissKeyboard style={[styles.footer, { borderTopColor: theme.colors.line, backgroundColor: theme.colors.bg, paddingBottom: 16 + bottomInset }]}>
            {footer}
          </DismissKeyboard>
        ) : null}
      </View>
      </ScreenScrollContext.Provider>
      </KeyboardAvoidingView>
      </View>
  );
}

type AccentTheme = { scheme: Scheme; colors: { surface: string; accent: string } };

/** A very soft lift. Light theme only, so the dark theme stays a flat solid edge. */
const lightLift: ViewStyle = Platform.OS === 'android'
  ? { elevation: 1 }
  : {
      shadowColor: '#111111',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.06,
      shadowRadius: 8,
    };

/**
 * Outer accent edge plus an inner clip whose radius is the outer radius minus the border,
 * so the corner stays concentric and children do not square off inside the stroke.
 */
export function accentFrame(theme: AccentTheme, borderWidth: number, lift = true): { frame: ViewStyle; body: ViewStyle } {
  return {
    frame: {
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.accent,
      borderWidth,
      borderRadius: radius.md,
      ...(lift && theme.scheme === 'light' ? lightLift : null),
    },
    body: {
      borderRadius: Math.max(0, radius.md - borderWidth),
      overflow: 'hidden',
      position: 'relative',
    },
  };
}

export function Card({
  children,
  style,
  onPress,
  accessibilityLabel,
  featured = false,
  compact = false,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  accessibilityLabel?: string;
  /** A slightly heavier accent edge for a primary card, such as the sober card. */
  featured?: boolean;
  /** Tighter padding for a tile that is mostly a number. */
  compact?: boolean;
}) {
  const theme = useAppTheme();
  const flat = StyleSheet.flatten(style) ?? {};
  const borderWidth = typeof flat.borderWidth === 'number' ? flat.borderWidth : featured ? stroke.featured : stroke.card;
  const borderColor = typeof flat.borderColor === 'string' ? flat.borderColor : theme.colors.accent;
  const chrome = accentFrame(theme, borderWidth);
  const box = [chrome.frame, { position: 'relative' as const }, style];
  const inner = (
    <View style={[styles.cardBody, chrome.body, compact ? { padding: 12, gap: 6 } : null]}>
      <FaintGrid />
      {children}
    </View>
  );
  if (!onPress) {
    return (
      <View style={box}>
        <HudCorners color={borderColor} />
        {inner}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [box, { opacity: pressed ? 0.86 : 1 }]}
    >
      <HudCorners color={borderColor} />
      {inner}
    </Pressable>
  );
}

/** A pulse line for Health Stats in the menu. The row label is the accessible name. */
export function Pulse({ color }: { color: string }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
      <Path d="M3 12h3.2l2.2-6 3.4 12 2.2-6H21" stroke={color} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  );
}

export function Pencil({ color }: { color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
      <Path d="M4 16.5V20h3.5L18.8 8.7a2.1 2.1 0 0 0 0-3L18.3 4.2a2.1 2.1 0 0 0-3 0L4 15.5v1z" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
      <Path d="M13.8 6.2l4 4" stroke={color} strokeWidth={1.6} />
    </Svg>
  );
}

/** Small edit mark. The surrounding card is the button, so the icon itself is not a second control. */
export function EditMark({ label }: { label: string }) {
  const theme = useAppTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <T variant="label">{label}</T>
      <View accessibilityElementsHidden style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}>
        <Pencil color={theme.colors.ink} />
      </View>
    </View>
  );
}

export function EditSheet({
  visible,
  title,
  intro,
  children,
  onClose,
  onSave,
  pending,
  saveLabel,
}: {
  visible: boolean;
  title: string;
  intro?: string;
  children: ReactNode;
  onClose: () => void;
  onSave: () => void;
  pending?: boolean;
  saveLabel: string;
}) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close editor" style={{ flex: 1 }} onPress={() => { dismissKeyboard(); onClose(); }} />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View
            style={{
              backgroundColor: theme.colors.bg,
              borderTopLeftRadius: radius.md,
              borderTopRightRadius: radius.md,
              paddingHorizontal: 20,
              paddingTop: 20,
              paddingBottom: 16 + insets.bottom,
              gap: 12,
              maxHeight: 640,
            }}
          >
            <DismissKeyboard>
              <T variant="title">{title}</T>
              {intro ? <T>{intro}</T> : null}
            </DismissKeyboard>
            <ScrollView {...inputScrollProps} automaticallyAdjustKeyboardInsets style={{ flexGrow: 0, maxHeight: 420 }}>
              <KeyboardForm>
                <DismissKeyboard>
                  <View style={{ gap: 12 }}>{children}</View>
                </DismissKeyboard>
              </KeyboardForm>
            </ScrollView>
            <KeyboardDoneBar />
            <Button label={saveLabel} pending={pending} onPress={onSave} />
            <Button label="Cancel" tone="quiet" onPress={onClose} disabled={pending} />
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

/** A short confirmation on a phone. The browser has no haptic engine. */
export function playSavedHaptic() {
  if (Platform.OS === 'web') return;
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
}

export function Button({
  label,
  onPress,
  tone = 'primary',
  disabled,
  pending,
  pendingLabel,
  accessibilityLabel,
  disabledReason,
}: {
  label: string;
  onPress: () => void;
  tone?: 'primary' | 'quiet' | 'sos' | 'success';
  disabled?: boolean;
  pending?: boolean;
  /** Shown beside the spinner while the press is in flight. */
  pendingLabel?: string;
  accessibilityLabel?: string;
  /** Shown under a disabled button, and read with it. Pending uses pendingLabel instead. */
  disabledReason?: string;
}) {
  const theme = useAppTheme();
  const inactive = Boolean(disabled || pending);
  const reason = disabled && !pending ? disabledReason?.trim() : '';
  const good = statsToneColors(theme.scheme).good;
  // Primary is a solid fill: light with dark text in the dark theme, dark with light text in the light theme.
  // Quiet is an outline on the card, so a secondary action is not mistaken for a switched-off control.
  // Success stays full colour when it is holding a saved state, so it does not look switched off.
  const tones = {
    primary: { bg: theme.colors.ink, fg: theme.colors.bg, border: 'transparent' },
    quiet: { bg: 'transparent', fg: theme.colors.ink, border: theme.colors.ink },
    sos: { bg: theme.colors.dangerFill, fg: theme.colors.dangerInk, border: 'transparent' },
    success: { bg: good.bg, fg: good.ink, border: 'transparent' },
  }[tone];
  const lit = tone === 'success' && Boolean(disabled) && !pending;
  const textStyle = [styles.buttonText, { color: tones.fg, fontFamily: theme.font.bodyStrong, fontSize: 16 * theme.scale }];
  return (
    <View style={{ gap: 6 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={pending && pendingLabel ? pendingLabel : accessibilityLabel ?? label}
        accessibilityHint={reason || undefined}
        accessibilityState={{ disabled: inactive }}
        disabled={inactive}
        onPress={() => {
          dismissKeyboardOnAction(label);
          onPress();
        }}
        style={({ pressed }) => [
          styles.button,
          {
            backgroundColor: tones.bg,
            borderColor: tones.border,
            borderWidth: tone === 'quiet' ? stroke.control : 0,
            opacity: lit ? 1 : inactive ? 0.45 : pressed ? 0.86 : 1,
          },
        ]}
      >
        {pending ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <ActivityIndicator color={tones.fg} />
            {pendingLabel ? <Text style={textStyle}>{pendingLabel}</Text> : null}
          </View>
        ) : <Text style={textStyle}>{label}</Text>}
      </Pressable>
      {reason ? <T variant="muted">{reason}</T> : null}
    </View>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
  textContentType,
  keyboardType,
  multiline,
  minLines,
  maxLines,
  hint,
  editable = true,
  maxLength,
  onBlur,
  onFocus,
  dismissOnSubmit,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  /** iOS autofill. Password fields default to `password`; sign-up passes `newPassword`. */
  textContentType?: 'password' | 'newPassword';
  keyboardType?: 'default' | 'email-address' | 'decimal-pad' | 'number-pad';
  /** Return inserts a new line. `minLines` and `maxLines` set how tall it grows. */
  multiline?: boolean;
  minLines?: number;
  maxLines?: number;
  hint?: string;
  editable?: boolean;
  maxLength?: number;
  onBlur?: () => void;
  onFocus?: () => void;
  /** Done closes the keyboard. A number pad has no Return key, so the Done bar does this. */
  dismissOnSubmit?: boolean;
}) {
  const theme = useAppTheme();
  const inputRef = useRef<TextInput>(null);
  const [revealed, setRevealed] = useState(false);
  const password = Boolean(secureTextEntry);
  const writing = Boolean(multiline || minLines);
  const numericPad = keyboardType === 'number-pad' || keyboardType === 'decimal-pad';
  const closePad = numericPad || Boolean(dismissOnSubmit);
  const keys = useKeyboardField(inputRef, writing);
  function closeKeyboard() {
    inputRef.current?.blur();
    dismissKeyboard();
  }
  // iOS paints the first TextInput placeholder with `color` when a custom font
  // is set, and ignores placeholderTextColor. An empty field uses the hint
  // colour for both, so an example never looks like something already typed.
  const textColor = value ? theme.colors.ink : theme.colors.placeholder;
  const lineHeight = Math.round(24 * theme.scale);
  const minHeight = minLines ? minLines * lineHeight + 24 : writing ? 110 : 52;
  const maxHeight = maxLines ? maxLines * lineHeight + 24 : undefined;
  const contentType = password ? (textContentType ?? 'password') : undefined;
  const input = (
    <TextInput
      ref={inputRef}
      accessibilityLabel={label}
      value={value}
      onChangeText={onChangeText}
      onBlur={onBlur}
      onFocus={onFocus}
      onSubmitEditing={closePad ? closeKeyboard : keys.onSubmitEditing}
      placeholder={placeholder}
      placeholderTextColor={theme.colors.placeholder}
      secureTextEntry={password && !revealed}
      textContentType={contentType}
      autoComplete={contentType === 'newPassword' ? 'password-new' : contentType === 'password' ? 'password' : undefined}
      keyboardType={keyboardType}
      returnKeyType={closePad ? 'done' : keys.returnKeyType}
      blurOnSubmit={closePad ? true : keys.blurOnSubmit}
      inputAccessoryViewID={keyboardAccessoryId(writing, keyboardType)}
      multiline={writing}
      editable={editable}
      maxLength={maxLength}
      autoCapitalize={password || keyboardType === 'email-address' ? 'none' : 'sentences'}
      autoCorrect={password ? false : keyboardType !== 'email-address'}
      style={[
        password ? styles.passwordInput : styles.input,
        {
          color: textColor,
          borderColor: theme.colors.line,
          backgroundColor: theme.colors.surface,
          fontFamily: theme.font.body,
          fontSize: 17 * theme.scale,
          lineHeight: minLines ? lineHeight : undefined,
          minHeight,
          maxHeight,
          textAlignVertical: writing ? 'top' : 'center',
        },
      ]}
    />
  );
  return (
    <View style={{ gap: 6 }}>
      <T variant="label">{label}</T>
      {password ? (
        <View
          style={[
            styles.input,
            styles.passwordRow,
            { borderColor: theme.colors.line, backgroundColor: theme.colors.surface, minHeight: 52 },
          ]}
        >
          {input}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            hitSlop={4}
            onPress={() => setRevealed((open) => !open)}
            style={styles.passwordToggle}
          >
            <PasswordEye revealed={revealed} color={theme.colors.ink} />
          </Pressable>
        </View>
      ) : (
        input
      )}
      {hint ? <T variant="muted">{hint}</T> : null}
    </View>
  );
}

function PasswordEye({ revealed, color }: { revealed: boolean; color: string }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
      <Path
        d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"
        stroke={color}
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
      <Path d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z" stroke={color} strokeWidth={1.6} />
      {revealed ? <Path d="M4 20L20 4" stroke={color} strokeWidth={1.6} strokeLinecap="round" /> : null}
    </Svg>
  );
}

/** A danger pill with a number. Colour is never used without the count. */
export function CountBadge({ count }: { count: number }) {
  const theme = useAppTheme();
  const label = requestBadgeText(count);
  if (!label) return null;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        minWidth: 18,
        height: 18,
        borderRadius: 9,
        paddingHorizontal: 4,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.colors.dangerFill,
      }}
    >
      <Text style={{ color: theme.colors.dangerInk, fontFamily: theme.font.bodyStrong, fontSize: 11, lineHeight: 14 }}>{label}</Text>
    </View>
  );
}

function GoodCheck() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
      <Path d="M5 12.5 9.2 16.7 19 7" stroke="#FFFFFF" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** Lets a long stage chip wrap inside the row instead of running off a phone. */
const CHOICE_LABEL_WRAP = { flexShrink: 1 };

export function Choice({
  label,
  selected,
  onPress,
  tone = 'default',
  badge = 0,
  selectOnPressIn = false,
  wrapLabel = false,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  /**
   * `alert` is the danger red, used when something is waiting. The label or badge carries the number. `good` is a filled green check when it is on.
   * `range` is the green date-range chip: green edge and words when off, solid bright green with dark words when on.
   */
  tone?: 'default' | 'alert' | 'good' | 'range';
  /** Unread count drawn as a numbered danger pill beside the label. */
  badge?: number;
  /** Wrap the words when the chip is wider than the screen. Other pills stay one line. */
  wrapLabel?: boolean;
  /**
   * The search field is still focused when a place result is tapped.
   * On iPhone that tap dismisses the keyboard and Pressable onPress does not run.
   * press-in selects the place before the keyboard takes the touch.
   */
  selectOnPressIn?: boolean;
}) {
  const theme = useAppTheme();
  const alert = tone === 'alert';
  const goodOn = tone === 'good' && selected;
  const range = tone === 'range' ? rangeChipColors(theme.scheme) : null;
  const choose = () => {
    onPress();
    dismissKeyboard();
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={tone === 'good' ? { selected, checked: selected } : { selected }}
      onPressIn={selectOnPressIn ? choose : undefined}
      onPress={() => {
        if (selectOnPressIn) {
          dismissKeyboard();
          return;
        }
        dismissKeyboard();
        onPress();
      }}
      style={[
        styles.choice,
        wrapLabel ? { maxWidth: '100%', flexShrink: 1 } : null,
        {
          borderColor: range ? range.edge : alert ? theme.colors.danger : goodOn ? '#047857' : selected ? theme.colors.ink : theme.colors.line,
          backgroundColor: range ? (selected ? range.edge : range.wash) : goodOn ? '#047857' : selected ? theme.colors.emphasisSoft : theme.colors.surface,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
        },
      ]}
    >
      {/*
        The words stay at their own width. flex:1 sets flexBasis to 0, so a
        shrink-wrapped pill clips the label and the row opens into a blank gap.
      */}
      <Text style={[{ fontFamily: theme.font.bodyStrong, color: range ? (selected ? range.onInk : range.edge) : alert ? theme.colors.danger : goodOn ? '#FFFFFF' : theme.colors.ink, fontSize: 15 * theme.scale }, wrapLabel ? CHOICE_LABEL_WRAP : null]}>{label}</Text>
      {goodOn || badge > 0 ? <View style={styles.choiceSpacer} /> : null}
      {goodOn ? <GoodCheck /> : null}
      <CountBadge count={badge} />
    </Pressable>
  );
}

export function ErrorNote({ children }: { children: string | null }) {
  const theme = useAppTheme();
  if (!children) return null;
  return (
    <View style={[styles.note, { backgroundColor: theme.colors.dangerSoft, borderLeftColor: theme.colors.danger }]}>
      <T variant="body" style={{ color: theme.colors.danger }}>{children}</T>
    </View>
  );
}

/** A failed chip or switch save. Small, and only after the choice has been put back. */
export function QuietNote({ children }: { children: string | null }) {
  if (!children) return null;
  return <T variant="muted">{children}</T>;
}

export function Stamp({ kind }: { kind: Verification }) {
  const theme = useAppTheme();
  const solid = kind === 'verified';
  const label = kind === 'verified' ? 'Checked' : kind === 'partial' ? 'Partly checked' : 'Not linked';
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        paddingVertical: 4,
        paddingHorizontal: 8,
        borderWidth: 1,
        borderColor: solid ? theme.colors.ink : theme.colors.line,
        backgroundColor: solid ? theme.colors.ink : 'transparent',
      }}
    >
      <T variant="label" style={{ color: solid ? theme.colors.bg : theme.colors.muted }}>{label}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 18, paddingBottom: 40 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, padding: 16 },
  cardBody: { padding: 20, gap: 8 },
  button: { minHeight: 52, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  buttonText: { letterSpacing: 0.4 },
  input: { borderWidth: stroke.control, borderRadius: radius.md, paddingHorizontal: 16, paddingVertical: 12, overflow: 'hidden' },
  passwordRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 0, paddingRight: 4, paddingLeft: 0 },
  passwordInput: { flex: 1, borderWidth: 0, backgroundColor: 'transparent', paddingLeft: 16, paddingRight: 4, paddingVertical: 12 },
  passwordToggle: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  choice: { borderWidth: stroke.control, borderRadius: radius.md, paddingHorizontal: 16, paddingVertical: 10, minHeight: 44, justifyContent: 'center', overflow: 'hidden', flexGrow: 0 },
  choiceSpacer: { flexGrow: 1, flexShrink: 0 },
  note: { borderRadius: radius.sm, borderLeftWidth: 3, padding: 14 },
});
