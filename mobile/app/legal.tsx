import React from "react";
import {
  ScreenContainer,
  Card,
  Label,
  SectionHeader,
} from "../src/components/ui";
export default function Legal() {
  return (
    <ScreenContainer title="Điều khoản & riêng tư">
      <Card>
        <SectionHeader title="Không gian riêng của gia đình" />
        <Label>
          Chỉ người được cấp quyền mới xem camera và dữ liệu theo nhà. Chủ nhà
          quản lý thành viên, thời gian lưu trữ và chia sẻ Telegram trong cài
          đặt.
        </Label>
        <Label>
          Hệ thống hỗ trợ nhận biết tình huống cần kiểm tra, không chẩn đoán
          bệnh lý hoặc thay thế chăm sóc trực tiếp.
        </Label>
        <Label>
          Camera và bằng chứng có thể chứa thông tin riêng tư. Chỉ chia sẻ lời
          mời cho người bạn tin tưởng.
        </Label>
      </Card>
    </ScreenContainer>
  );
}
