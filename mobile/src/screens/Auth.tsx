import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { auth } from "../services/api";
import { useApp } from "../state/app";
import {
  Card,
  ErrorState,
  FormInput,
  Icon,
  Label,
  PasswordInput,
  PrimaryButton,
  ScreenContainer,
  SecondaryButton,
  Toggle,
  s,
} from "../components/ui";
import { colors as c } from "../components/theme";
export type AuthMode =
  "login" | "register" | "verify" | "forgot" | "code" | "password";
const email = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Email không hợp lệ")
  .max(254);
const titles: Record<AuthMode, string> = {
  login: "Đăng nhập",
  register: "Đăng ký",
  verify: "Xác minh email",
  forgot: "Quên mật khẩu",
  code: "Quên mật khẩu",
  password: "Quên mật khẩu",
};
export default function AuthScreen() {
  const params = useLocalSearchParams<{
    mode?: AuthMode | "reset";
    token?: string;
    email?: string;
  }>();
  const requested =
    params.mode === "reset" ? "password" : params.mode || "login";
  const mode: AuthMode = requested in titles ? requested : "login";
  const { login } = useApp();
  const [step, setStep] = useState<AuthMode>(mode),
    [error, setError] = useState<Error | null>(null),
    [message, setMessage] = useState(""),
    [code, setCode] = useState(""),
    [resetToken, setResetToken] = useState(params.token || ""),
    [consent, setConsent] = useState(false);
  useEffect(() => {
    setStep(mode === "password" && params.token ? "password" : mode);
    setResetToken(params.token || "");
  }, [mode, params.token]);
  const needsEmail =
    ["login", "register", "forgot", "code", "verify"].includes(step) &&
    !resetToken;
  const needsPassword = ["login", "register", "password"].includes(step);
  const schema = z
    .object({
      email: needsEmail ? email : z.string(),
      name:
        step === "register"
          ? z.string().trim().min(1, "Nhập họ tên").max(120)
          : z.string(),
      password: needsPassword
        ? z
            .string()
            .min(step === "login" ? 1 : 10, "Mật khẩu cần ít nhất 10 ký tự")
            .max(256)
        : z.string(),
      confirm: z.string(),
      code:
        ["verify", "code"].includes(step) && !resetToken
          ? z.string().regex(/^\d{8}$/, "Nhập mã 8 chữ số")
          : z.string(),
    })
    .refine(
      (v) =>
        !["register", "password"].includes(step) || v.password === v.confirm,
      { path: ["confirm"], message: "Mật khẩu xác nhận chưa khớp." },
    );
  const {
    control,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
    setValue,
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      email: params.email || "",
      name: "",
      password: "",
      confirm: "",
      code: "",
    },
  });
  function change(next: AuthMode) {
    setStep(next);
    setError(null);
    setMessage("");
    setValue("password", "");
    setValue("confirm", "");
  }
  async function submit(v: {
    email: string;
    name: string;
    password: string;
    confirm: string;
    code: string;
  }) {
    setError(null);
    setMessage("");
    try {
      if (step === "login") await login(v.email, v.password);
      if (step === "register") {
        if (!consent)
          throw new Error("Vui lòng đồng ý điều khoản và chính sách riêng tư.");
        const result = await auth.submit("register", {
          name: v.name,
          email: v.email,
          password: v.password,
        });
        setMessage(result.message);
        change("verify");
      }
      if (step === "verify") {
        const result = await auth.submit(
          "verify",
          resetToken ? { token: resetToken } : { code: v.code },
        );
        setMessage(result.message);
        setResetToken("");
        change("login");
        setMessage(result.message);
      }
      if (step === "forgot") {
        const r = await auth.submit("forgot", { email: v.email });
        change("code");
        setMessage(r.message);
      }
      if (step === "code") {
        await auth.submit("reset/check", { email: v.email, code: v.code });
        setCode(v.code);
        change("password");
      }
      if (step === "password") {
        const r = await auth.submit(
          "reset",
          resetToken
            ? { token: resetToken, password: v.password }
            : { email: getValues("email"), code, password: v.password },
        );
        setCode("");
        setResetToken("");
        change("login");
        setMessage(r.message);
      }
    } catch (e) {
      setError(e as Error);
    }
  }
  const input = (
    key: "name" | "email" | "password" | "confirm" | "code",
    label: string,
    password = false,
  ) => (
    <Controller
      key={key}
      control={control}
      name={key}
      render={({ field: { onChange, onBlur, value } }) =>
        password ? (
          <PasswordInput
            label={label}
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            error={errors[key]?.message}
          />
        ) : (
          <FormInput
            label={label}
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            error={errors[key]?.message}
            autoCapitalize={key === "name" ? "words" : "none"}
            keyboardType={
              key === "email"
                ? "email-address"
                : key === "code"
                  ? "number-pad"
                  : "default"
            }
            maxLength={key === "code" ? 8 : undefined}
            autoComplete={
              key === "code"
                ? "one-time-code"
                : key === "email"
                  ? "email"
                  : "name"
            }
          />
        )
      }
    />
  );
  const submitButton = (
    <PrimaryButton
      title={
        isSubmitting
          ? "Đang xử lý…"
          : step === "forgot"
            ? "Gửi mã đặt lại"
            : step === "code"
              ? "Xác nhận mã"
              : step === "password"
                ? "Lưu mật khẩu mới"
                : step === "register"
                  ? "Tạo tài khoản"
                  : step === "verify"
                    ? "Xác nhận mã"
                    : "Đăng nhập"
      }
      disabled={isSubmitting || (step === "register" && !consent)}
      onPress={() => void handleSubmit(submit)()}
    />
  );
  return (
    <ScreenContainer auth>
      <View style={[s.row, { justifyContent: "space-between" }]}>
        <Pressable
          accessibilityLabel="Quay lại đăng nhập"
          onPress={() => change("login")}
        >
          <Icon name="arrow-back" />
        </Pressable>
        <Text style={s.brand}>⌂ AnNhà</Text>
        <Icon name="shield" />
      </View>
      {["login", "register"].includes(step) && (
        <Image
          source={require("../../assets/living.png")}
          style={{ height: 130, borderRadius: 14 }}
          contentFit="cover"
        />
      )}
      <View style={{ alignItems: "center", paddingVertical: 12, gap: 8 }}>
        <Icon
          name={step === "verify" ? "mark-email-read" : "roofing"}
          size={38}
        />
        <Text style={[s.brand, { fontSize: 30 }]}>AnNhà</Text>
        <Label muted>Nhà an tâm, mình an lòng</Label>
      </View>
      <Card>
        <Text style={s.heading}>{titles[step]}</Text>
        {["forgot", "code", "password"].includes(step) && (
          <View
            style={[
              s.row,
              {
                justifyContent: "space-between",
                backgroundColor: c.low,
                padding: 12,
                borderRadius: 12,
              },
            ]}
          >
            {["Email", "Mã xác minh", "Mật khẩu mới"].map((name, i) => (
              <Text
                key={name}
                style={[
                  s.tiny,
                  {
                    color:
                      (step === "forgot" ? 0 : step === "code" ? 1 : 2) === i
                        ? c.teal
                        : c.muted,
                  },
                ]}
              >
                {i + 1} · {name}
              </Text>
            ))}
          </View>
        )}
        {error && <ErrorState error={error} />}
        {message && <Label>{message}</Label>}
        {step === "register" && input("name", "Họ và tên")}
        {needsEmail && input("email", "Email")}
        {needsPassword &&
          input(
            "password",
            step === "password" ? "Mật khẩu mới" : "Mật khẩu",
            true,
          )}
        {["register", "password"].includes(step) &&
          input("confirm", "Xác nhận mật khẩu", true)}
        {["verify", "code"].includes(step) && !resetToken && (
          <>
            <Label muted>
              Mã 8 chữ số trong email. Thời hạn theo email của máy chủ.
            </Label>
            {input("code", "Mã xác minh")}
          </>
        )}
        {step === "register" && (
          <>
            <Toggle
              label="Tôi đồng ý điều khoản và chính sách riêng tư"
              value={consent}
              onChange={setConsent}
            />
            <Pressable onPress={() => router.push("/legal")}>
              <Label muted>Đọc điều khoản & quyền riêng tư ›</Label>
            </Pressable>
          </>
        )}

        {submitButton}
        {["verify", "code", "password"].includes(step) && (
          <SecondaryButton
            title="Gửi lại mã"
            disabled={isSubmitting}
            onPress={() => {
              const parsed = email.safeParse(getValues("email"));
              if (!parsed.success) {
                setError(new Error("Nhập email trước khi gửi lại mã."));
                return;
              }
              void auth
                .submit(step === "verify" ? "resend" : "forgot", {
                  email: parsed.data,
                })
                .then((r) => setMessage(r.message))
                .catch(setError);
            }}
          />
        )}
        <View style={[s.row, { justifyContent: "center", paddingTop: 10 }]}>
          {(["login", "register", "forgot"] as const).map((next) => (
            <Pressable
              key={next}
              onPress={() => {
                setResetToken("");
                change(next);
              }}
            >
              <Text style={[s.muted, { color: c.teal }]}>{titles[next]}　</Text>
            </Pressable>
          ))}
        </View>
      </Card>
    </ScreenContainer>
  );
}
