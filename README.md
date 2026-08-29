# BVN Online Checklist 16 Point — Functional Mockup

Bản mockup responsive được hợp nhất từ 12 màn hình Stitch, sử dụng tone navy và mô phỏng đầy đủ luồng nghiệp vụ chính trong BRD.

## Chạy cục bộ

```powershell
npm install
npm run dev
```

Mở `http://127.0.0.1:5173`. Dữ liệu demo được lưu bằng `localStorage` trên trình duyệt.

## Tài khoản demo

Mật khẩu chung: `demo`.

| Mã | Vai trò |
| --- | --- |
| `OP001` | Operator |
| `QA001` | QA |
| `SUP001` | Supervisor Operator |
| `SUPQA001` | Supervisor QA |
| `QM001` | Quality Manager |
| `ADM001` | Admin |

## Luồng đã mô phỏng

- Bộ dữ liệu Dashboard có đủ Draft, Submitted, QA Draft, NG mở/đã đóng, chờ Supervisor xác nhận và Shipment OK trên nhiều ngày, Line và loại sản phẩm.
- Đăng nhập nội bộ sau lớp phiên Microsoft giả lập.
- Điều hướng và quyền màn hình theo 6 vai trò, trong đó Supervisor Operator và Supervisor QA là hai vai trò tách biệt.
- Tạo phiếu theo số điểm của template đang Active (không hard-code 16), chỉ dùng Pass/Fail.
- Ghi chú và vùng ảnh của từng điểm chỉ hiện khi chọn Fail; mọi Fail bắt buộc ghi chú và ít nhất một ảnh.
- Sau checklist có ảnh tổng quan sản phẩm bắt buộc ít nhất một ảnh; Admin cấu hình riêng số ảnh tổng quan tối đa và số ảnh tối đa cho mỗi điểm.
- Operator và QA đều ký thật, gửi và khóa phiếu độc lập; không phụ thuộc bên nào thực hiện trước.
- Operator và QA đều lưu `Production Order`, `Part No.` và `Quantity` trên từng phiếu một sản phẩm. Một Production Order chỉ gắn với đúng một Part No.; Quantity áp dụng cho cả PO. Khi nhập một PO đã có phiếu trước, Part No., mô tả, khách hàng và Quantity được kế thừa và khóa, không cho nhập Part No. thứ hai cho cùng PO.
- QA tự lấy sản phẩm thực tế, nhập hoặc quét Production Order + serial như Operator; hệ thống ghép cặp sau bằng Production Order + Serial + vòng kiểm tra.
- Chỉ tiêu QA: Admin bật loại sản phẩm nào thì QA chỉ thấy loại đó; tỷ lệ lấy mẫu được cấu hình riêng theo từng loại và làm tròn lên từ Quantity của PO. QA được lấy vượt mẫu tối thiểu với cảnh báo; Operator không được vượt Quantity.
- Cấu hình mặc định của app: tỷ lệ lấy mẫu QA GearBox 100%, Motor 10%, GearMotor 100%, cả ba loại đều được bật; tối đa 3 ảnh cho mỗi điểm kiểm tra, tối đa 6 ảnh tổng quan; ngưỡng cảnh báo Supervisor xác nhận quá hạn là 8 giờ.
- Bản nháp giữ chỗ chỉ tiêu và khóa định danh `PO + Serial + Role + Round` cho tới khi chính người tạo chủ động hủy. Khi hủy, hệ thống xóa ảnh/chữ ký chưa gửi và trả lại ngay chỉ tiêu cùng khóa; không có tự hủy theo thời gian.
- Đối chiếu ngay khi đủ hai phiếu đã gửi, không chờ chữ ký Supervisor.
- Khi đủ hai phiếu cùng vòng, hệ thống đối chiếu và ghi nhận kết luận NG nội bộ ngay. NG chỉ hiện để tái kiểm sau khi Supervisor Operator và Supervisor QA đều ký phiếu thuộc trách nhiệm của mình.
- Mở NG nếu hai bên khác nhau hoặc nếu kết quả đã đồng nhất nhưng sản phẩm còn bất kỳ Fail nào.
- Supervisor Operator và Supervisor QA là hai role riêng; mỗi role chỉ ký phiếu đúng loại để xác nhận người kiểm tra đã làm việc, không phê duyệt chất lượng sản phẩm.
- Shipment OK chỉ khi hai phiếu đồng nhất, toàn bộ Pass và cả hai phiếu đã được hai Supervisor tương ứng ký.
- Sau sửa chữa, Operator và QA tạo vòng mới, kiểm tra lại toàn bộ điểm và yêu cầu Supervisor ký lại; lịch sử vòng cũ không bị sửa.
- Quality Manager có Dashboard kiểm toán và Báo cáo/xuất dữ liệu; không có quyền template, ký xác nhận hoặc xử lý NG.
- Admin chỉ có Quản lý mẫu checklist và Quản trị người dùng, vai trò, Line, Shift, cấu hình; không có Dashboard, Lịch sử giao dịch hay chức năng giải phóng bản nháp theo BRD.
- NG không phải menu độc lập: Operator/QA mở tác vụ tái kiểm từ Dashboard hoặc Lịch sử; Supervisor theo dõi qua Dashboard, Thông báo và Lịch sử.
- Chuông và trang thông báo theo từng người nhận, có trạng thái đã đọc và cảnh báo quá hạn theo cấu hình.
- Supervisor chỉ nhận phiếu sau khi người kiểm tra ký gửi; bản nháp chỉ chủ phiếu thấy và chỉ được hủy khi chính người tạo chủ động hủy.
- Sau khi gửi xong một sản phẩm R1, app giữ phiên đơn hàng và đưa người kiểm tra về nhập Serial kế tiếp. Sau bước chọn loại sản phẩm, người dùng có thể tiếp tục một trong nhiều đơn hàng đang làm, mở bản nháp của đơn hàng đó hoặc bắt đầu đơn hàng mới.
- Lịch sử chỉ đọc, tìm kiếm/lọc; báo cáo lọc theo thời gian, máy/Part No., loại, Line, trạng thái, xuất CSV và in PDF.
- Quản lý phiên bản checklist, người dùng, vai trò và cấu hình lấy mẫu.

## Kiến trúc chuyển đổi

`dataverse.ts` chuẩn hóa dữ liệu mock thành các bảng `bvn_inspection`, `bvn_inspectionresult`, `bvn_ngcase`, `bvn_orderworksession`, `bvn_checklistitem`, `bvn_userprofile`, `bvn_appconfig` và `lib_Evidence`. Ảnh tổng quan dùng `EvidenceType = ProductOverview`, tách khỏi ảnh từng điểm; mỗi evidence có `InspectionId`, `PointCode`, `Round`, người/thời điểm tạo và cờ xoá mềm. Evidence đã xoá không hydrate lại vào UI nhưng metadata vẫn được giữ để audit. `domain.ts` chứa quy tắc thuần, gồm `validateOrderConsistency` ràng buộc mỗi Production Order chỉ một Part No.; `store.tsx` là lớp dữ liệu/trạng thái thay thế được. Khi triển khai thật, có thể đổi persistence localStorage sang Dataverse connector mà không đổi luồng màn hình.

Các nguyên tắc UI đang dùng để chuyển sang Canvas Apps:

- `ChecklistEditor` là một component dùng chung cho Operator và QA; khi chuyển sang Canvas chỉ cần một component library component chứa gallery điểm kiểm tra.
- Mỗi màn hình dùng container ngang/dọc và breakpoint rõ ràng; không phụ thuộc tọa độ tuyệt đối theo tablet.
- Pass/Fail là hai button với trạng thái lựa chọn; ghi chú và ảnh Fail dùng thuộc tính `Visible`, tương ứng trực tiếp với biến/component state trong Canvas.
- Dashboard card, filter bar, table/gallery, status chip và empty state là các khối độc lập, không dựa vào hover để hoàn thành nghiệp vụ.
- Bộ lọc dùng các control riêng có label; hành động điều hướng dùng button rõ ràng và có vùng bấm tối thiểu 44 px.
- Logic đối chiếu, phân quyền và chuyển trạng thái nằm ngoài component giao diện để có thể chuyển thành Power Fx hoặc Power Automate mà không đổi cấu trúc màn hình.

Tài liệu ánh xạ chi tiết nằm tại `../doc/UI_Architecture_Stitch_BVN.md`.

## Kiểm tra

```powershell
npm test
npm run build
```
