import React, { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Image } from "expo-image";
import { fromByteArray } from "base64-js";
import { router } from "expo-router";
import { useIsFocused } from "@react-navigation/native";
import { useSocket } from "../services/realtime/socket";
import { mediaSource } from "../services/api/client";
import { dateTime, type Camera } from "../services/api/types";
import { colors as c } from "./theme";
import { Card, Icon, Label, StatusBadge, s } from "./ui";
const illustrations = {
  living: require("../../assets/living.png"),
  bedroom: require("../../assets/bedroom.png"),
  entrance: require("../../assets/entrance.png"),
};
function illustration(name: string) {
  const normalized = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return /ngu|bed/.test(normalized)
    ? illustrations.bedroom
    : /cua|entrance/.test(normalized)
      ? illustrations.entrance
      : illustrations.living;
}
export function CameraImage({
  camera,
  live = false,
  fullscreen = false,
  showOverlays = true,
}: {
  camera: Camera;
  live?: boolean;
  fullscreen?: boolean;
  showOverlays?: boolean;
}) {
  const focused = useIsFocused(),
    [frame, setFrame] = useState(""),
    [last, setLast] = useState(0),
    [now, setNow] = useState(Date.now()),
    [failed, setFailed] = useState(false),
    [imageRatio, setImageRatio] = useState(4 / 3);
  const time = useRef(0);
  const status = useSocket(
    live && focused && camera.online ? "/ws/cameras/" + camera.id : undefined,
    (data) => {
      if (
        !(data instanceof ArrayBuffer) ||
        data.byteLength > 1048576 ||
        data.byteLength < 3
      )
        return;
      const bytes = new Uint8Array(data);
      if (
        bytes[0] !== 255 ||
        bytes[1] !== 216 ||
        bytes[2] !== 255 ||
        Date.now() - time.current < 200
      )
        return;
      time.current = Date.now();
      setFrame("data:image/jpeg;base64," + fromByteArray(bytes));
      setLast(time.current);
    },
  );
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!focused) {
      setFrame("");
      setLast(0);
    }
  }, [focused]);
  useEffect(() => {
    setFrame("");
    setLast(0);
    setFailed(false);
    setImageRatio(4 / 3);
  }, [camera.id]);
  const fresh = !!frame && status === "connected" && now - last < 5000;
  const real = !!frame || (camera.snapshot_available && !failed);
  return (
    <View
      style={[
        { backgroundColor: c.mint, overflow: "hidden" },
        fullscreen
          ? { flex: 1, backgroundColor: "black" }
          : { aspectRatio: live ? imageRatio : 16 / 10, borderRadius: 12 },
      ]}
    >
      <Image
        source={
          frame
            ? { uri: frame }
            : real
              ? mediaSource(`/cameras/${camera.id}/snapshot`)
              : illustration(camera.name)
        }
        cachePolicy={frame ? "none" : real ? "memory" : "disk"}
        contentFit={fullscreen || live ? "contain" : "cover"}
        onLoad={({ source }) => {
          if (live && source.width > 0 && source.height > 0) {
            const ratio = source.width / source.height;
            setImageRatio((previous) => previous === ratio ? previous : ratio);
          }
        }}
        style={{ width: "100%", height: "100%" }}
        onError={() => setFailed(true)}
      />
      {showOverlays && (
        <>
          <View
            style={{
              position: "absolute",
              top: 10,
              left: 10,
              right: fullscreen ? undefined : 10,
              gap: 8,
              flexDirection: "row",
              justifyContent: "space-between",
            }}
          >
            <StatusBadge
              text={
                fresh
                  ? "● TRỰC TIẾP"
                  : camera.online
                    ? "Đang kết nối"
                    : "Ngoại tuyến"
              }
              danger={!camera.online}
            />
            <StatusBadge
              text={fresh ? "JPEG" : real ? "Ảnh gần nhất" : "Ảnh minh họa"}
            />
          </View>
          <View
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              right: 0,
              padding: 13,
              backgroundColor: "#00363099",
            }}
          >
            <Text style={[s.buttonText, { textAlign: "left" }]}>
              {camera.name}
            </Text>
            <Text style={{ color: "white", fontSize: 10, marginTop: 4 }}>
              {fresh
                ? "Đang nhận hình từ thiết bị"
                : frame
                  ? "Nhận hình: " + dateTime(new Date(last).toISOString())
                  : real
                    ? "Ảnh lưu gần nhất · không phải trực tiếp"
                    : "Hình ảnh thiết bị sẽ xuất hiện khi kết nối"}
            </Text>
            {status === "denied" && (
              <Text style={{ color: "white" }}>
                Quyền xem hoặc phiên đã hết hạn.
              </Text>
            )}
          </View>
        </>
      )}
    </View>
  );
}
export function CameraCard({ camera }: { camera: Camera }) {
  return (
    <Card>
      <Pressable
        accessibilityLabel={"Xem " + camera.name}
        onPress={() => router.push(`/camera/${camera.id}`)}
      >
        <CameraImage camera={camera} />
        <View style={[s.row, { marginTop: 12 }]}>
          <Icon name={camera.online ? "sensors" : "sensors-off"} />
          <View style={{ flex: 1 }}>
            <Label muted>
              {camera.online
                ? "Đang kết nối"
                : "Kết nối cuối: " + dateTime(camera.last_seen)}
            </Label>
          </View>
          <Icon name="chevron-right" />
        </View>
      </Pressable>
    </Card>
  );
}
