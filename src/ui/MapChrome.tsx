import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { OSM_CONTRIBUTORS } from '@/domain/routeConsent';
import { CONFIRM_DRAW, DRAW_SNAP_FAILED, DRAW_SNAPPED, DRAW_TICK_GREEN, KEEP_DRAWING } from '@/domain/routeAdjust';
import {
  FULL_SCREEN_PANEL_GAP,
  fullScreenControlLift,
  fullScreenMapHeight,
  fullScreenPanelMaxHeight,
} from '@/domain/fullScreenMap';
import { drawCloseLabel } from '@/domain/drawStroke';
import { USE_THIS_ROUTE, USE_THIS_ROUTE_HINT, routeTickVisible } from '@/domain/drawnRouteReady';
import { RUBBER_TIP, RUBBER_TIP_DISMISS, RUBBER_WORD } from '@/domain/rubberTip';
import { RECALCULATE_HINT, RECALCULATE_ROUTE, RUBBER_LABEL, RUBBER_ON_LABEL, type DrawTool } from '@/domain/drawErase';
import { MAP_CREDIT, type MapScheme } from '@/domain/outdoorRoute';
import {
  fullScreenModalVisible,
  fullScreenShowsNativeMap,
  inlineMapMounted,
  nextFullScreenPhase,
  type FullScreenPhase,
} from '@/ui/mapCamera';
import { ShowMyLocationButton } from '@/ui/ShowMyLocation';
import { radius, useAppTheme } from '@/ui/theme';
import { Pencil, T } from '@/ui/ui';

export const FULL_SCREEN_MAP = 'Full screen map';
export const CLOSE_FULL_SCREEN_MAP = 'Close full screen map';
export const MAP_STYLE_SWITCH = 'Map style: light or dark';
export const RECENTRE_MAP = 'Re-centre';

const INK = '#121212';
const FILL = '#FFFFFF';

function CornerButton({
  label,
  onPress,
  top,
  left,
  bottom,
  right,
  disabled = false,
  active = false,
  hint,
  children,
}: {
  label: string;
  /** Filled green while this tool is on. */
  active?: boolean;
  hint?: string;
  onPress: () => void;
  top?: number;
  left?: number;
  bottom?: number;
  right?: number;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled, selected: active }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={{
        position: 'absolute',
        top,
        left,
        bottom,
        right,
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: active ? DRAW_TICK_GREEN : FILL,
        borderWidth: 1,
        borderColor: active ? '#FFFFFF' : INK,
        opacity: disabled ? 0.4 : 1,
        zIndex: 4,
      }}
    >
      {children}
    </Pressable>
  );
}

function ExpandIcon() {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
      <Path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" stroke={INK} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function CollapseIcon() {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
      <Path d="M10 10H4V4M4 10l7-7M14 14h6v6M20 14l-7 7" stroke={INK} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function SunIcon() {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
      <Circle cx={12} cy={12} r={3.2} stroke={INK} strokeWidth={1.8} />
      <Path d="M12 3.2v2.4M12 18.4v2.4M3.2 12h2.4M18.4 12h2.4M6 6l1.7 1.7M16.3 16.3 18 18M18 6l-1.7 1.7M7.7 16.3 6 18" stroke={INK} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

function MoonIcon() {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
      <Path d="M15.5 3.5a7.8 7.8 0 1 0 5 12.2A8.2 8.2 0 0 1 15.5 3.5Z" stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
    </Svg>
  );
}

function UndoIcon() {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
      <Path d="M8 8H4v4M4.6 8.4A8 8 0 1 1 6 17.5" stroke={INK} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function ClearIcon() {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
      <Path d="M8 8l8 8M16 8l-8 8" stroke={INK} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

function RubberIcon({ active }: { active: boolean }) {
  const ink = active ? '#FFFFFF' : INK;
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
      <Path d="M14.6 4.2 20 9.6a1.4 1.4 0 0 1 0 2L12.4 19.2H7.6L4 15.6a1.4 1.4 0 0 1 0-2l8.6-9.4a1.4 1.4 0 0 1 2 0Z" stroke={ink} strokeWidth={1.8} strokeLinejoin="round" />
      <Path d="M9 9.2 15 15.2M12.4 19.2H20" stroke={ink} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

/** Where the rubber sits: the column under the pen and X, a little wider so its word fits. */
const RUBBER_TOP = 112;
const RUBBER_RIGHT = 56;
const RUBBER_WIDTH = 52;
const RUBBER_HEIGHT = 58;

/**
 * The rubber, with its name written under the icon so it reads as a rubber at a glance.
 * Slightly bigger than the round buttons, with extra tap room around it.
 */
function RubberButton({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Drag over the line to wipe it out."
      accessibilityState={{ selected: active }}
      onPress={onPress}
      hitSlop={8}
      style={{
        position: 'absolute',
        top: RUBBER_TOP,
        right: RUBBER_RIGHT,
        width: RUBBER_WIDTH,
        height: RUBBER_HEIGHT,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
        backgroundColor: active ? DRAW_TICK_GREEN : FILL,
        borderWidth: 1,
        borderColor: active ? '#FFFFFF' : INK,
        zIndex: 4,
      }}
    >
      <RubberIcon active={active} />
      <T
        maxFontSizeMultiplier={1.2}
        numberOfLines={1}
        style={{ fontSize: 12, lineHeight: 14, color: active ? '#FFFFFF' : INK }}
      >
        {RUBBER_WORD}
      </T>
    </Pressable>
  );
}

/** The one-time tip, a small pill to the left of the rubber with a point towards it. Tap to dismiss. */
function RubberTip({ onDismiss }: { onDismiss: () => void }) {
  return (
    <View
      pointerEvents={'box-none'}
      style={{
        position: 'absolute',
        top: RUBBER_TOP + 8,
        right: RUBBER_RIGHT + RUBBER_WIDTH + 10,
        maxWidth: 210,
        flexDirection: 'row',
        alignItems: 'center',
        zIndex: 5,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${RUBBER_TIP}. ${RUBBER_TIP_DISMISS}`}
        onPress={onDismiss}
        hitSlop={6}
        style={{
          flexShrink: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingVertical: 6,
          paddingLeft: 10,
          paddingRight: 8,
          borderRadius: 16,
          backgroundColor: INK,
        }}
      >
        <T maxFontSizeMultiplier={1.3} style={{ flexShrink: 1, fontSize: 13, lineHeight: 17, color: '#FFFFFF' }}>
          {RUBBER_TIP}
        </T>
        <T style={{ fontSize: 15, lineHeight: 17, color: '#FFFFFF' }}>
          ×
        </T>
      </Pressable>
      {/* The point, towards the rubber. */}
      <View
        pointerEvents={'none'}
        style={{
          width: 0,
          height: 0,
          borderTopWidth: 7,
          borderBottomWidth: 7,
          borderLeftWidth: 8,
          borderTopColor: 'transparent',
          borderBottomColor: 'transparent',
          borderLeftColor: INK,
        }}
      />
    </View>
  );
}

function TickIcon() {
  return (
    <Svg width={28} height={28} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
      <Path d="M5 12.5 9.2 16.7 19 7" stroke="#FFFFFF" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function MapCredit({ scheme, lift = 0 }: { scheme: MapScheme; lift?: number }) {
  const onDark = scheme === 'dark';
  return (
    <View pointerEvents={'none'} style={{ position: 'absolute', left: 56, right: 8, bottom: 8 + lift, zIndex: 4 }}>
      <T
        variant="muted"
        maxFontSizeMultiplier={1.4}
        style={{
          alignSelf: 'flex-start',
          fontSize: 11,
          lineHeight: 14,
          color: onDark ? '#F3F3EE' : '#3A3A36',
          backgroundColor: onDark ? 'rgba(20,20,20,0.86)' : 'rgba(255,255,255,0.92)',
          paddingHorizontal: 6,
          paddingVertical: 3,
          borderRadius: 6,
          overflow: 'hidden',
        }}
      >
        {`${MAP_CREDIT} ${OSM_CONTRIBUTORS}`}
      </T>
    </View>
  );
}

function RecentreButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={RECENTRE_MAP}
      onPress={onPress}
      style={{
        position: 'absolute',
        top: 8,
        right: 8,
        minWidth: 44,
        height: 44,
        paddingHorizontal: 12,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: FILL,
        borderWidth: 1,
        borderColor: INK,
        zIndex: 3,
      }}
    >
      <T style={{ color: INK, fontSize: 14, lineHeight: 18 }}>Re-centre</T>
    </Pressable>
  );
}

export function MapShell({
  here,
  height,
  expanded,
  scheme,
  locating,
  onShowMyLocation,
  onRecentre,
  onExpand,
  onCollapse,
  onToggleStyle,
  problem,
  mapLabel,
  drawing = false,
  onToggleDraw,
  onUndoDraw,
  onClearDraw,
  onConfirmDraw,
  onKeepDrawing,
  canKeepDrawing = false,
  onUseRoute,
  canUseRoute = false,
  canUndoDraw = false,
  canClearDraw = false,
  canConfirmDraw = false,
  confirmPending = false,
  statusNote = null,
  panel = null,
  drawTool = 'pen',
  onRubber,
  onRecalculate,
  canRecalculate = false,
  rubberTip = false,
  onDismissRubberTip,
  children,
}: {
  here: boolean;
  height: number;
  expanded: boolean;
  scheme: MapScheme;
  locating: boolean;
  onShowMyLocation?: () => void;
  onRecentre?: () => void;
  onExpand: () => void;
  onCollapse: () => void;
  onToggleStyle: () => void;
  problem?: string | null;
  mapLabel?: string;
  drawing?: boolean;
  onToggleDraw?: () => void;
  onUndoDraw?: () => void;
  onClearDraw?: () => void;
  onConfirmDraw?: () => void;
  onKeepDrawing?: () => void;
  canKeepDrawing?: boolean;
  /** The full-screen green tick: closes the map and goes to the name and Save button. */
  onUseRoute?: () => void;
  /** A made route is ready to save. The tick shows only full screen, and not while drawing or snapping. */
  canUseRoute?: boolean;
  canUndoDraw?: boolean;
  canClearDraw?: boolean;
  canConfirmDraw?: boolean;
  confirmPending?: boolean;
  /** Shown on the map once drawing has finished, including a successful snap. */
  statusNote?: string | null;
  /**
   * Route figures floated on the full screen map near the bottom. The map keeps
   * the whole screen; the bottom controls are lifted above this panel.
   */
  panel?: ReactNode;
  /** The pen or the rubber, while draw mode is on. */
  drawTool?: DrawTool;
  onRubber?: () => void;
  /** Re-snaps what is left after a wipe. Shown in place of the green tick. */
  onRecalculate?: () => void;
  canRecalculate?: boolean;
  /** The one-time "Wrong bit?" tip beside the rubber. */
  rubberTip?: boolean;
  onDismissRubberTip?: () => void;
  children: ReactNode;
}) {
  const theme = useAppTheme();
  const rubberOn = drawing && drawTool === 'rubber';
  // The pen and the rubber are one choice: only the tool in use is highlighted.
  const penOn = drawing && drawTool !== 'rubber';
  const showRecalculate = canRecalculate && onRecalculate != null;
  const showUseRoute = onUseRoute != null && routeTickVisible({
    expanded,
    drawing,
    pending: confirmPending,
    recalculate: showRecalculate,
    ready: canUseRoute,
  });
  const showKeepDrawing = canKeepDrawing && onKeepDrawing != null && !drawing;
  const base = mapLabel?.trim() || 'Map with footpaths';
  const [panelHeight, setPanelHeight] = useState(0);
  const showPanel = expanded && panel != null && panel !== false;
  const lift = fullScreenControlLift(showPanel, panelHeight);
  return (
    <View style={expanded ? { flex: 1, height } : { gap: 8 }}>
      <View
        accessibilityLabel={here ? `${base}. You are here.` : base}
        style={{
          height,
          width: '100%',
          borderRadius: expanded ? 0 : radius.md,
          overflow: 'hidden',
          position: 'relative',
          backgroundColor: scheme === 'dark' ? '#141414' : theme.colors.sunken,
        }}
      >
        {children}
        {expanded ? (
          <CornerButton label={CLOSE_FULL_SCREEN_MAP} top={8} left={8} onPress={onCollapse}>
            <CollapseIcon />
          </CornerButton>
        ) : (
          <CornerButton label={FULL_SCREEN_MAP} top={8} left={8} onPress={onExpand}>
            <ExpandIcon />
          </CornerButton>
        )}
        <CornerButton label={MAP_STYLE_SWITCH} bottom={8 + lift} left={8} onPress={onToggleStyle}>
          {scheme === 'dark' ? <SunIcon /> : <MoonIcon />}
        </CornerButton>
        {onRecentre ? <RecentreButton onPress={onRecentre} /> : null}
        {onRecentre || !onShowMyLocation ? null : <ShowMyLocationButton pending={locating} onPress={onShowMyLocation} />}
        {onToggleDraw ? (
          <CornerButton label={penOn ? 'Done' : 'Draw'} top={8} right={60} onPress={onToggleDraw}>
            <Pencil color={penOn ? '#047857' : INK} />
          </CornerButton>
        ) : null}
        {onToggleDraw && (drawing || canUndoDraw || canClearDraw) ? (
          <>
            <CornerButton label="Undo" top={60} right={8} disabled={!canUndoDraw} onPress={() => { if (canUndoDraw) onUndoDraw?.(); }}>
              <UndoIcon />
            </CornerButton>
            <CornerButton label={drawCloseLabel(drawing)} top={60} right={60} disabled={!canClearDraw} onPress={() => { if (canClearDraw) onClearDraw?.(); }}>
              <ClearIcon />
            </CornerButton>
            {onRubber ? (
              <RubberButton
                label={rubberOn ? RUBBER_ON_LABEL : RUBBER_LABEL}
                active={rubberOn}
                onPress={onRubber}
              />
            ) : null}
            {onRubber && rubberTip && onDismissRubberTip ? <RubberTip onDismiss={onDismissRubberTip} /> : null}
          </>
        ) : null}
        {statusNote && (!drawing || statusNote === DRAW_SNAP_FAILED) ? (
          <View pointerEvents={'none'} style={{ position: 'absolute', top: 58, left: 8, right: 112, zIndex: 4 }}>
            <T
              maxFontSizeMultiplier={1.5}
              style={{
                alignSelf: 'flex-start',
                fontSize: 14,
                lineHeight: 18,
                color: statusNote?.startsWith(DRAW_SNAPPED) || statusNote === DRAW_SNAP_FAILED ? '#FFFFFF' : INK,
                backgroundColor: statusNote?.startsWith(DRAW_SNAPPED)
                  ? DRAW_TICK_GREEN
                  : statusNote === DRAW_SNAP_FAILED
                    ? theme.colors.danger
                    : 'rgba(255,255,255,0.94)',
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 8,
                overflow: 'hidden',
              }}
            >
              {statusNote}
            </T>
          </View>
        ) : null}
        {showRecalculate ? (
          <View pointerEvents={'box-none'} style={{ position: 'absolute', left: 0, right: 0, bottom: 72 + lift, alignItems: 'center', zIndex: 7 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={RECALCULATE_ROUTE}
              accessibilityHint={RECALCULATE_HINT}
              accessibilityState={{ disabled: confirmPending }}
              disabled={confirmPending}
              onPress={onRecalculate}
              hitSlop={6}
              style={{
                minHeight: 56,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                paddingHorizontal: 20,
                borderRadius: 28,
                backgroundColor: DRAW_TICK_GREEN,
                borderWidth: 2,
                borderColor: '#FFFFFF',
                opacity: confirmPending ? 0.45 : 1,
              }}
            >
              <TickIcon />
              <T maxFontSizeMultiplier={1.6} style={{ color: '#FFFFFF', fontSize: 18, lineHeight: 22, fontFamily: theme.font.bodyStrong }}>
                {RECALCULATE_ROUTE}
              </T>
            </Pressable>
          </View>
        ) : null}
        {showKeepDrawing || showUseRoute ? (
          <View
            pointerEvents={'box-none'}
            style={{
              position: 'absolute',
              left: 8,
              right: 8,
              bottom: (showRecalculate ? 140 : 72) + lift,
              flexDirection: 'row',
              flexWrap: 'wrap',
              justifyContent: 'center',
              gap: 10,
              zIndex: 7,
            }}
          >
            {showKeepDrawing ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={KEEP_DRAWING}
                accessibilityHint="Adds to the route already on the map, without losing it."
                onPress={onKeepDrawing}
                hitSlop={6}
                style={{
                  minHeight: 56,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  paddingHorizontal: 20,
                  borderRadius: 28,
                  // Beside the green tick, Keep drawing steps back so the tick is the clear finish.
                  backgroundColor: showUseRoute ? '#FFFFFF' : DRAW_TICK_GREEN,
                  borderWidth: 2,
                  borderColor: showUseRoute ? DRAW_TICK_GREEN : '#FFFFFF',
                }}
              >
                <Pencil color={showUseRoute ? DRAW_TICK_GREEN : '#FFFFFF'} />
                <T
                  maxFontSizeMultiplier={1.6}
                  style={{ color: showUseRoute ? DRAW_TICK_GREEN : '#FFFFFF', fontSize: 18, lineHeight: 22, fontFamily: theme.font.bodyStrong }}
                >
                  {KEEP_DRAWING}
                </T>
              </Pressable>
            ) : null}
            {showUseRoute ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={USE_THIS_ROUTE}
                accessibilityHint={USE_THIS_ROUTE_HINT}
                onPress={onUseRoute}
                hitSlop={6}
                style={{
                  minHeight: 56,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  paddingHorizontal: 20,
                  borderRadius: 28,
                  backgroundColor: DRAW_TICK_GREEN,
                  borderWidth: 2,
                  borderColor: '#FFFFFF',
                }}
              >
                <TickIcon />
                <T maxFontSizeMultiplier={1.6} style={{ color: '#FFFFFF', fontSize: 18, lineHeight: 22, fontFamily: theme.font.bodyStrong }}>
                  {USE_THIS_ROUTE}
                </T>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {drawing && canConfirmDraw && onConfirmDraw && !showRecalculate ? (
          <View pointerEvents={'box-none'} style={{ position: 'absolute', left: 0, right: 0, bottom: 72 + lift, alignItems: 'center', zIndex: 7 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={CONFIRM_DRAW}
              accessibilityState={{ disabled: confirmPending }}
              disabled={confirmPending}
              onPress={onConfirmDraw}
              style={{
                width: 56,
                height: 56,
                borderRadius: 28,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: DRAW_TICK_GREEN,
                borderWidth: 2,
                borderColor: '#FFFFFF',
                opacity: confirmPending ? 0.45 : 1,
              }}
            >
              <TickIcon />
            </Pressable>
          </View>
        ) : null}
        <MapCredit scheme={scheme} lift={lift} />
        {showPanel ? (
          <View
            accessibilityLabel="Route figures"
            onLayout={(event) => {
              const next = event.nativeEvent.layout.height;
              setPanelHeight((current) => (Math.abs(current - next) > 1 ? next : current));
            }}
            style={{
              position: 'absolute',
              left: FULL_SCREEN_PANEL_GAP,
              right: FULL_SCREEN_PANEL_GAP,
              bottom: FULL_SCREEN_PANEL_GAP,
              maxHeight: fullScreenPanelMaxHeight(height),
              zIndex: 8,
              borderRadius: 14,
              backgroundColor: theme.colors.surface,
              shadowColor: '#000000',
              shadowOpacity: 0.18,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 2 },
              elevation: 4,
            }}
          >
            <ScrollView
              style={{ flexGrow: 0 }}
              contentContainerStyle={{ padding: 10 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator
            >
              {panel}
            </ScrollView>
          </View>
        ) : null}
      </View>
      {problem ? <T variant="muted">{problem}</T> : null}
    </View>
  );
}

export function MapFrame({
  here,
  height = 280,
  scheme,
  locating,
  onShowMyLocation,
  onRecentre,
  onToggleStyle,
  onRestore,
  problem,
  renderMap,
  bar,
  mapLabel,
  drawing,
  onToggleDraw,
  onUndoDraw,
  onClearDraw,
  onConfirmDraw,
  onKeepDrawing,
  canKeepDrawing = false,
  onUseRoute,
  canUseRoute = false,
  onExitDraw,
  canUndoDraw,
  canClearDraw,
  canConfirmDraw,
  confirmPending,
  statusNote,
  drawTool,
  onRubber,
  onRecalculate,
  canRecalculate,
  rubberTip,
  onDismissRubberTip,
}: {
  here: boolean;
  height?: number;
  scheme: MapScheme;
  locating: boolean;
  onShowMyLocation?: () => void;
  onRecentre?: () => void;
  onToggleStyle: () => void;
  onRestore: () => void;
  problem?: string | null;
  renderMap: (view: { height: number; expanded: boolean }) => ReactNode;
  /** Accessible name of the map. The footpath name stays when this is omitted. */
  mapLabel?: string;
  /** Figures and route buttons, floated on the bottom of the map only while it is full screen. */
  bar?: ReactNode;
  drawing?: boolean;
  onToggleDraw?: () => void;
  onUndoDraw?: () => void;
  onClearDraw?: () => void;
  onConfirmDraw?: () => void;
  onKeepDrawing?: () => void;
  canKeepDrawing?: boolean;
  /** Called once the full-screen map has closed after the green tick, to go to the save card. */
  onUseRoute?: () => void;
  canUseRoute?: boolean;
  /** Leaves draw mode and keeps the sketch. Called when the full-screen map closes. */
  onExitDraw?: () => void;
  canUndoDraw?: boolean;
  canClearDraw?: boolean;
  canConfirmDraw?: boolean;
  confirmPending?: boolean;
  statusNote?: string | null;
  drawTool?: DrawTool;
  onRubber?: () => void;
  onRecalculate?: () => void;
  canRecalculate?: boolean;
  rubberTip?: boolean;
  onDismissRubberTip?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [phase, setPhase] = useState<FullScreenPhase>('closed');
  // The full screen map takes the whole screen between the safe-area insets.
  // The route figures float on it (see MapShell's panel) instead of reserving
  // a band under a shortened map, which left a large blank area.
  const fullHeight = fullScreenMapHeight(window.height, insets.top, insets.bottom);
  const modalVisible = fullScreenModalVisible(phase);
  const showNativeMap = fullScreenShowsNativeMap(phase);
  // Set by the green tick so the page goes to the save card once the inline map is back.
  const goToSave = useRef(false);
  function collapse() {
    // The inline map's page would stay locked if draw mode carried on after closing.
    if (drawing) onExitDraw?.();
    setPhase((current) => nextFullScreenPhase(current, 'unmount-map'));
  }
  function finishWithRoute() {
    // Closes at once; no reload. The scroll waits for the page to be showing again.
    goToSave.current = true;
    collapse();
  }
  useEffect(() => {
    if (phase !== 'opening' && phase !== 'closing') return undefined;
    const frame = requestAnimationFrame(() => {
      if (phase === 'opening') {
        setPhase((current) => nextFullScreenPhase(current, 'mount-map'));
        return;
      }
      setPhase((current) => nextFullScreenPhase(current, 'hide-modal'));
      onRestore();
      if (goToSave.current) {
        goToSave.current = false;
        // One more frame so the page has its layout back before it is measured.
        requestAnimationFrame(() => onUseRoute?.());
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [phase, onRestore, onUseRoute]);
  const shell = (expanded: boolean, viewHeight: number, mountMap: boolean, panel: ReactNode = null) => (
    <MapShell
      here={here}
      height={viewHeight}
      expanded={expanded}
      scheme={scheme}
      locating={locating}
      onShowMyLocation={onShowMyLocation}
      onRecentre={onRecentre}
      onExpand={() => setPhase((current) => nextFullScreenPhase(current, 'expand'))}
      onCollapse={collapse}
      onToggleStyle={onToggleStyle}
      problem={expanded ? null : problem}
      mapLabel={mapLabel}
      drawing={drawing}
      onToggleDraw={onToggleDraw}
      onUndoDraw={onUndoDraw}
      onClearDraw={onClearDraw}
      onConfirmDraw={onConfirmDraw}
      onKeepDrawing={onKeepDrawing}
      canKeepDrawing={canKeepDrawing}
      onUseRoute={onUseRoute ? finishWithRoute : undefined}
      canUseRoute={canUseRoute}
      canUndoDraw={canUndoDraw}
      canClearDraw={canClearDraw}
      canConfirmDraw={canConfirmDraw}
      confirmPending={confirmPending}
      statusNote={statusNote}
      panel={panel}
      drawTool={drawTool}
      onRubber={onRubber}
      onRecalculate={onRecalculate}
      canRecalculate={canRecalculate}
      rubberTip={rubberTip}
      onDismissRubberTip={onDismissRubberTip}
    >
      {mountMap ? renderMap({ height: viewHeight, expanded }) : null}
    </MapShell>
  );
  return (
    <>
      {inlineMapMounted(phase) ? shell(false, height, true) : <View style={{ height }} />}
      <Modal visible={modalVisible} animationType="none" onRequestClose={collapse} statusBarTranslucent>
        <View
          style={{
            flex: 1,
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
            paddingLeft: insets.left,
            paddingRight: insets.right,
            backgroundColor: scheme === 'dark' ? '#141414' : '#F7F5F0',
          }}
        >
          {modalVisible ? shell(true, fullHeight, showNativeMap, showNativeMap ? bar : null) : null}
        </View>
      </Modal>
    </>
  );
}
