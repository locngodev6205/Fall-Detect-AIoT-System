import React, { useState } from "react";
import { Text, View, useWindowDimensions } from "react-native";
import Svg, { Circle, Path, Line, Text as SvgText } from "react-native-svg";
import { useQuery } from "@tanstack/react-query";
import { environment } from "../services/api";
import type { Point, Reading } from "../services/api/types";
import { dateTime } from "../services/api/types";
import { useHomeData, useApp } from "../state/app";
import {
  AlertBanner,
  Card,
  Choice,
  EmptyState,
  Label,
  MetricCard,
  Pager,
  QueryState,
  ScreenContainer,
  SectionHeader,
  s,
} from "../components/ui";
import { colors as c } from "../components/theme";
export function readingText(reading: Reading | undefined) {
  return reading?.quality === "valid" && reading.value !== null
    ? `${reading.value.toFixed(1)} ${reading.unit}`
    : "—";
}
export function chartGeometry(points: Point[], width: number, height: number) {
  const valid = points.filter(
    (p) => p.y !== null && Number.isFinite(p.y) && Number.isFinite(p.x),
  );
  if (!valid.length) return { path: "", dots: [], min: 0, max: 0 };
  const low = Math.min(...valid.map((p) => p.y!)),
    high = Math.max(...valid.map((p) => p.y!));
  const padding =
    low === high ? Math.max(1, Math.abs(low) * 0.05) : (high - low) * 0.1;
  const min = low - padding,
    max = high + padding;
  const first = points[0]?.x || 0,
    last = points.at(-1)?.x || first;
  let drawing = false;
  const dots: { x: number; y: number; value: number }[] = [];
  const path = points
    .map((p) => {
      if (p.y === null || !Number.isFinite(p.y) || !Number.isFinite(p.x)) {
        drawing = false;
        return "";
      }
      const x = 44 + ((p.x - first) / Math.max(1, last - first)) * (width - 60),
        y = height - 30 - ((p.y - min) / (max - min)) * (height - 50);
      dots.push({ x, y, value: p.y });
      const command = drawing ? "L" : "M";
      drawing = true;
      return `${command}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return { path, dots, min, max };
}
export function chartPath(points: Point[], width: number, height: number) {
  return chartGeometry(points, width, height).path;
}
export function Chart({ points, unit }: { points: Point[]; unit: string }) {
  const width = Math.min(useWindowDimensions().width - 64, 620),
    height = 170;
  const { path: d, dots, min, max } = chartGeometry(points, width, height);
  return d ? (
    <View>
      <Label muted>{unit} · khoảng trống = thiếu số đo</Label>
      <Svg width={width} height={height}>
        {[0, 0.5, 1].map((fraction) => {
          const y = 20 + fraction * (height - 50);
          return (
            <React.Fragment key={fraction}>
              <Line x1={44} x2={width - 16} y1={y} y2={y} stroke={c.line} />
              <SvgText x={2} y={y + 4} fontSize={10} fill={c.muted}>
                {(max - fraction * (max - min)).toFixed(1)}
              </SvgText>
            </React.Fragment>
          );
        })}
        <Line
          x1={20}
          y1={height - 20}
          x2={width - 20}
          y2={height - 20}
          stroke={c.line}
        />
        <Path d={d} stroke={c.teal} strokeWidth={2.5} fill="none" />
        {dots.map((dot, index) => (
          <Circle
            key={index}
            testID="telemetry-point"
            cx={dot.x}
            cy={dot.y}
            r={3.5}
            fill={c.teal}
          />
        ))}
        <SvgText x={20} y={height - 3} fontSize={10} fill={c.muted}>
          {points[0]
            ? new Date(points[0].x).toLocaleTimeString("vi-VN", {
                hour: "2-digit",
                minute: "2-digit",
              })
            : ""}
        </SvgText>
        <SvgText x={width - 70} y={height - 3} fontSize={10} fill={c.muted}>
          Hiện tại
        </SvgText>
      </Svg>
    </View>
  ) : (
    <EmptyState title="Chưa có dữ liệu đồ thị" icon="query-stats" />
  );
}
export default function EnvironmentScreen() {
  const { homeId } = useApp();
  const { rooms, cameras } = useHomeData();
  const [room, setRoom] = useState(""),
    [selected, setSelected] = useState(""),
    [hours, setHours] = useState("1"),
    [metric, setMetric] = useState("temperature"),
    [page, setPage] = useState(1);
  const eligible =
    cameras.data?.filter((c) => !room || c.room_id === room) || [];
  const camera = eligible.find((c) => c.id === selected) || eligible[0];
  const id = camera?.id;
  const q = useQuery({
    queryKey: ["environment", homeId, id, hours],
    queryFn: () => environment.summary(id!, Number(hours)),
    enabled: !!id,
    refetchInterval: 15000,
  });
  const history = useQuery({
    queryKey: ["environment", homeId, id, hours, "history", page],
    queryFn: () => environment.history(id!, Number(hours), page),
    enabled: !!id,
    refetchInterval: 15000,
  });
  const latest = q.data?.latest;
  const readings = latest?.payload.readings;
  return (
    <ScreenContainer
      onRefresh={() => {
        void q.refetch();
        void history.refetch();
      }}
      refreshing={q.isRefetching}
    >
      <Text style={s.heading}>Môi trường sống</Text>
      <Card>
        <Choice
          label="Phòng"
          value={room}
          options={[
            { value: "", label: "Tất cả phòng" },
            ...(rooms.data || []).map((r) => ({ value: r.id, label: r.name })),
          ]}
          onChange={(v) => {
            setRoom(v);
            setSelected("");
            setPage(1);
          }}
        />
        <Choice
          label="Thiết bị"
          value={id || ""}
          options={eligible.map((c) => ({ value: c.id, label: c.name }))}
          onChange={(v) => {
            setSelected(v);
            setPage(1);
          }}
        />
        <Choice
          label="Khoảng thời gian"
          value={hours}
          options={[
            { value: "1", label: "1 giờ" },
            { value: "24", label: "24 giờ" },
            { value: "72", label: "3 ngày" },
            { value: "168", label: "7 ngày" },
          ]}
          onChange={(v) => {
            setHours(v);
            setPage(1);
          }}
        />
      </Card>
      {!id ? (
        <QueryState query={cameras}>
          <EmptyState title="Chưa có thiết bị được cấp quyền" />
        </QueryState>
      ) : (
        <QueryState query={q}>
          <SectionHeader title="Chỉ số ghi nhận gần nhất" />
          {latest?.simulated && (
            <AlertBanner text="Bản ghi mô phỏng trong dữ liệu máy chủ · không phải số đo thực." />
          )}
          <View style={[s.row, { flexWrap: "nowrap", alignItems: "stretch" }]}>
            <MetricCard
              compact
              label="Nhiệt độ"
              value={readingText(readings?.temperature)}
              icon="thermostat"
            />
            <MetricCard
              compact
              label="Độ ẩm"
              value={readingText(readings?.humidity)}
              icon="water-drop"
            />
            <MetricCard
              compact
              label="Gas"
              value={readingText(readings?.gas)}
              icon="air"
            />
          </View>
          <Label muted>
            {latest
              ? dateTime(latest.observed_at)
              : "Chưa có dữ liệu trong khoảng đã chọn"}
          </Label>
          <Card>
            <SectionHeader title="Biểu đồ xu hướng" />
            <Choice
              label="Chỉ số"
              value={metric}
              options={[
                { value: "temperature", label: "Nhiệt độ" },
                { value: "humidity", label: "Độ ẩm" },
                { value: "gas", label: "Khí gas" },
              ]}
              onChange={setMetric}
            />
            {Object.entries(q.data?.series[metric] || {}).map(
              ([unit, points]) => (
                <Chart key={unit} points={points} unit={unit} />
              ),
            )}
            {!Object.keys(q.data?.series[metric] || {}).length && (
              <EmptyState title="Chưa có dữ liệu đồ thị" />
            )}
            <Label muted>
              Độ phủ {q.data?.coverage_percent ?? "—"}% ·{" "}
              {q.data?.sample_count ?? 0} bản ghi ·{" "}
              {q.data?.simulated_count ?? 0} mô phỏng
            </Label>
          </Card>
          <Card>
            <SectionHeader title="Lịch sử đo" />
            <QueryState query={history}>
              {history.data?.items.map((row) => (
                <View key={row.id} style={{ gap: 5, paddingVertical: 8 }}>
                  <Label muted>
                    {dateTime(row.observed_at)}
                    {row.simulated ? " · Mô phỏng" : ""}
                  </Label>
                  <Label>
                    {readingText(row.payload.readings.temperature)} ·{" "}
                    {readingText(row.payload.readings.humidity)} ·{" "}
                    {readingText(row.payload.readings.gas)}
                  </Label>
                </View>
              ))}
              {!history.data?.items.length && (
                <EmptyState title="Chưa có lịch sử đo" />
              )}
              <Pager
                page={page}
                total={history.data?.total_pages || 1}
                onChange={setPage}
              />
            </QueryState>
          </Card>
        </QueryState>
      )}
    </ScreenContainer>
  );
}
