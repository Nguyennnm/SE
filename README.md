# TechStore — Smart Electronics Store

**AI-powered E-commerce & Store Management System**

TechStore là hệ thống thương mại điện tử và quản lý cửa hàng thiết bị công nghệ, tích hợp trợ lý mua sắm thông minh dựa trên Retrieval-Augmented Generation (RAG).

Hệ thống hỗ trợ toàn bộ quy trình từ tìm kiếm, tư vấn, so sánh sản phẩm, đặt hàng, thanh toán đến quản lý danh mục, tồn kho, khách hàng, phân quyền nhân viên và báo cáo kinh doanh.

Dự án được xây dựng trong khuôn khổ môn học **Nhập môn Công nghệ phần mềm — Trường Đại học Khoa học Tự nhiên, ĐHQG-HCM (HCMUS)**.

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=white)
![pgvector](https://img.shields.io/badge/pgvector-4169E1)
![AI](https://img.shields.io/badge/AI-RAG%20%26%20Agent-8B5CF6)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)

## Thành viên nhóm

**Mã nhóm 07**

| MSSV | Họ và tên |
| --- | --- |
| 23120283 | Phạm Quốc Khánh |
| 23120299 | Y Nguyên Mlô |
| 24120017 | Nguyễn Trọng An |
| 24120343 | Hoàng Lê Đăng Khoa |
| 24120459 | Huỳnh Minh Thuận |

## 1. Live Demo

Trải nghiệm hệ thống tại:

- **Website:** [TechStore Live Demo](https://techstore-web-97h9.onrender.com/)
- **Source code:** [GitHub Repository](https://github.com/Nguyennnm/SE)

## 2. Key Features

### 2.1. Customer — Chức năng khách hàng

| Chức năng | Mô tả |
| --- | --- |
| Authentication | Đăng ký, đăng nhập, đăng xuất, đổi và khôi phục mật khẩu. |
| Customer Profile | Quản lý thông tin cá nhân. |
| Product Discovery | Khám phá sản phẩm theo danh mục và thương hiệu. |
| Product Search | Tìm kiếm sản phẩm theo từ khóa. |
| Advanced Filtering | Lọc theo giá, thương hiệu, thông số kỹ thuật và tình trạng tồn kho. |
| Product Details | Xem hình ảnh, mô tả, thông số kỹ thuật và các phiên bản SKU. |
| Product Comparison | So sánh thông số giữa các sản phẩm. |
| Recently Viewed | Theo dõi những sản phẩm đã xem gần đây. |
| Best Selling | Sắp xếp sản phẩm theo doanh số trong 30 ngày gần nhất. |
| Shopping Cart | Thêm, xóa và thay đổi số lượng sản phẩm trong giỏ hàng. |
| Checkout | Đặt hàng và cung cấp thông tin giao nhận. |
| Payment | Thanh toán COD hoặc VNPay Sandbox. |
| Order Tracking | Theo dõi trạng thái và lịch sử đơn hàng. |
| Order Cancellation | Hủy đơn hàng khi đáp ứng điều kiện. |
| Promotions | Xem và sử dụng các chương trình khuyến mãi, mã giảm giá. |
| AI Product Advisor | Tư vấn mua sắm và hỗ trợ khách hàng bằng ngôn ngữ tự nhiên. |

### 2.2. Administration — Chức năng quản trị

| Module | Chức năng |
| --- | --- |
| Dashboard | Tổng quan tình hình hoạt động của cửa hàng. |
| Product Management | Quản lý sản phẩm, phiên bản và thông tin sản phẩm. |
| Category Management | Quản lý danh mục sản phẩm. |
| Brand Management | Quản lý thương hiệu. |
| Inventory Management | Theo dõi tồn kho và lịch sử biến động kho hàng. |
| Inventory Alerts | Thiết lập ngưỡng cảnh báo và xử lý cảnh báo tồn kho. |
| Inventory Adjustment | Tạo yêu cầu, phê duyệt và thực hiện điều chỉnh tồn kho. |
| Customer Management | Tra cứu và quản lý thông tin khách hàng. |
| Staff Management | Quản lý tài khoản và trạng thái hoạt động của nhân viên. |
| Role-Based Access Control | Quản lý vai trò, quyền hạn và phân quyền chức năng. |
| Sales Reports | Báo cáo doanh thu và hoạt động bán hàng. |
| Product Reports | Báo cáo tình hình kinh doanh sản phẩm. |
| Inventory Reports | Báo cáo tình trạng tồn kho. |
| Order Reports | Thống kê đơn hàng theo trạng thái. |
| RAG Administration | Quản lý nguồn tri thức và quá trình lập chỉ mục cho chatbot. |

## 3. AI Product Advisor

TechStore tích hợp trợ lý AI hỗ trợ khách hàng tìm kiếm sản phẩm, đưa ra quyết định mua sắm và giải đáp các câu hỏi liên quan đến cửa hàng.

Thay vì chỉ sử dụng kiến thức có sẵn của mô hình ngôn ngữ lớn (LLM), hệ thống truy xuất dữ liệu từ cơ sở dữ liệu nội bộ và các nguồn tri thức đã được quản lý để nâng cao độ chính xác của câu trả lời.

### 3.1. AI Capabilities

| Chức năng | Mô tả |
| --- | --- |
| Product Recommendation | Đề xuất sản phẩm theo ngân sách, nhu cầu và tiêu chí sử dụng. |
| Natural Language Search | Tìm kiếm sản phẩm bằng ngôn ngữ tự nhiên. |
| Product Comparison | So sánh giá và thông số kỹ thuật giữa các sản phẩm. |
| Store Policy Q&A | Giải đáp các câu hỏi về chính sách cửa hàng từ nguồn tri thức nội bộ. |
| Hybrid Retrieval | Kết hợp tìm kiếm từ khóa và tìm kiếm ngữ nghĩa. |
| Structured Retrieval | Truy xuất thông tin có cấu trúc từ PostgreSQL. |
| Conversation Memory | Duy trì ngữ cảnh hội thoại qua nhiều lượt tương tác. |
| Agent Tool Calling | Cho phép chatbot sử dụng các công cụ nghiệp vụ của hệ thống. |
| Cart Integration | Hỗ trợ thao tác với giỏ hàng và xác nhận trước các hành động thay đổi dữ liệu. |
| Web Search Fallback | Tìm kiếm thông tin kỹ thuật công khai khi dữ liệu nội bộ không đủ. |
| Source Citation | Hiển thị nguồn thông tin hỗ trợ câu trả lời. |
| Privacy Protection | Hạn chế sử dụng thông tin riêng tư trong các truy vấn bên ngoài. |
| Model Fallback | Hỗ trợ mô hình ngôn ngữ dự phòng theo cấu hình. |

### 3.2. RAG Architecture

```mermaid
flowchart TD
    A["Customer / Chat Interface"] --> B["AI Orchestrator"]
    B --> C["Structured Retrieval"]
    B --> D["Hybrid Retrieval"]
    B --> T["Agent Tools"]
    C --> PG[("PostgreSQL")]
    D --> KB[("Knowledge Base / pgvector")]
    T --> X["Catalog, comparison & cart"]
    PG --> E{"Evidence Gate"}
    KB --> E
    E -->|"Đủ thông tin"| F["Internal Evidence"]
    E -->|"Thiếu thông tin kỹ thuật công khai"| W["Web Search Fallback / Tavily"]
    E -->|"Thiếu thông tin nội bộ"| N["Thông báo giới hạn thông tin"]
    F --> L["LLM / Gemini - XKiro"]
    W --> L
    L --> R["Grounded Response"]
    X --> R
    N --> R
    R --> A
```

Hệ thống ưu tiên sử dụng PostgreSQL và Knowledge Base nội bộ đối với các thông tin đặc thù của TechStore như giá bán, tồn kho, khuyến mãi và chính sách cửa hàng.

Web Search Fallback chỉ được sử dụng cho các thông tin kỹ thuật công khai phù hợp, không thay thế nguồn dữ liệu chính thức của cửa hàng. Khi không có đủ bằng chứng, chatbot thông báo giới hạn thông tin thay vì tự suy diễn.

### 3.3. Knowledge Base & RAG Administration

Knowledge Base của TechStore được tổ chức thành hai nhóm nguồn tri thức:

- **Product Catalog:** Thông tin sản phẩm từ PostgreSQL.
- **Store Policies:** Chính sách thanh toán, giao hàng, bảo hành và đổi trả.

Quản trị viên có thể sử dụng giao diện RAG Admin để:

- Nhập và cập nhật nội dung nguồn tri thức.
- Thực hiện lập chỉ mục và tái lập chỉ mục.
- Theo dõi trạng thái các tác vụ indexing.
- Kiểm tra độ bao phủ và tính hợp lệ của chỉ mục.
- Phát hiện các tài liệu chưa được lập chỉ mục hoặc xử lý thất bại.

```mermaid
flowchart TD
    A[("Product Catalog / PostgreSQL")] --> C["Data Extraction & Document Building"]
    B["Store Policies / RAG Admin"] --> C
    C --> D["Embedding & Indexing"]
    D --> E[("PostgreSQL + pgvector")]
    E --> F["Knowledge Base / Retrieval"]
```

## 4. System Architecture

Hệ thống được tổ chức theo kiến trúc Client–Server, trong đó backend được xây dựng theo hướng Modular Monolith nhằm phân tách các nghiệp vụ và đơn giản hóa quá trình triển khai.

```mermaid
flowchart TD
    Customer["Customer"]
    Staff["Administrator / Staff"]
    subgraph Frontend["Presentation Layer"]
        UI["React / TypeScript / Vite"]
        Store["Storefront"]
        Admin["Admin Workspace"]
        Chat["Chat Interface"]
        UI --- Store
        UI --- Admin
        UI --- Chat
    end
    subgraph Backend["Application Layer — Node.js / Express"]
        API["REST API"]
        Auth["Authentication & RBAC"]
        Catalog["Product Catalog"]
        Cart["Cart & Order"]
        Inventory["Inventory"]
        CRM["Customers"]
        Promotion["Promotions"]
        Reports["Reporting"]
        AI["AI Advisor & RAG Admin"]
        API --- Auth
        API --- Catalog
        API --- Cart
        API --- Inventory
        API --- CRM
        API --- Promotion
        API --- Reports
        API --- AI
    end
    subgraph Data["Data Layer"]
        DB[("PostgreSQL / Supabase")]
        Vector[("pgvector / Knowledge Store")]
        DB --- Vector
    end
    subgraph External["External Services"]
        LLM["Gemini / XKiro API"]
        Embedding["Embedding API"]
        Search["Tavily Search API"]
        Payment["VNPay Sandbox"]
    end
    Customer --> Store
    Customer --> Chat
    Staff --> Admin
    UI <-->|"HTTP / REST"| API
    API <--> DB
    AI <--> Vector
    AI <--> LLM
    AI <--> Embedding
    AI <--> Search
    Cart <--> Payment
```

## 5. Technology Stack

| Layer | Technologies |
| --- | --- |
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL |
| Cloud Database | Supabase |
| Vector Store | pgvector |
| AI / LLM | Gemini, XKiro |
| Embedding | Gemini Embedding API |
| Retrieval | Structured Search, Full-Text Search, Vector Search, Reciprocal Rank Fusion |
| Web Search | Tavily Search API |
| Data Validation | Zod |
| Payment | VNPay Sandbox, pay-sandbox |
| Authentication & Authorization | Session-based Authentication, RBAC |
| Deployment | Render |
| Containerization | Docker, Docker Compose |
| Version Control | Git, GitHub |
| Project Management | Jira |

## 6. Repository Structure

```text
SE/
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── account/
│   │   │   ├── admin/
│   │   │   ├── catalog-admin/
│   │   │   └── chat/
│   │   ├── hooks/
│   │   ├── services/
│   │   └── utils/
│   ├── scripts/
│   ├── .env.example
│   └── package.json
│
├── backend/
│   ├── src/
│   │   ├── config/
│   │   ├── middleware/
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── users/
│   │   │   ├── catalog/
│   │   │   ├── cart/
│   │   │   ├── order/
│   │   │   ├── customer/
│   │   │   ├── inventory/
│   │   │   ├── promotions/
│   │   │   ├── reporting/
│   │   │   └── ai-advisor/
│   │   │       ├── admin/
│   │   │       ├── agent/
│   │   │       ├── ingestion/
│   │   │       ├── providers/
│   │   │       └── retrieval/
│   │   ├── app.ts
│   │   └── server.ts
│   ├── scripts/
│   ├── tests/
│   ├── .env.example
│   └── package.json
│
├── database/
│   ├── schema.sql
│   ├── migrations/
│   └── seed/
│
├── data/
│   └── phongvu_catalog_current.json
│
├── docs/
├── compose.yaml
├── setup_windows.ps1
├── verify_windows.ps1
└── README.md
```

## 7. Database & Data Management

Cơ sở dữ liệu PostgreSQL quản lý các nhóm dữ liệu chính của hệ thống:

- Sản phẩm, danh mục, thương hiệu, thông số kỹ thuật và biến thể SKU.
- Tài khoản, khách hàng, vai trò và quyền hạn.
- Giỏ hàng, đơn hàng, thanh toán và khuyến mãi.
- Tồn kho, lịch sử biến động và yêu cầu điều chỉnh tồn kho.
- Nguồn tri thức, tài liệu, vector embeddings và lịch sử hội thoại AI.

Dữ liệu danh mục sản phẩm được xây dựng từ snapshot sản phẩm của Phong Vũ, phục vụ mục đích học tập và mô phỏng hệ thống thương mại điện tử.

Nhóm sử dụng PostgreSQL trên Supabase làm cơ sở dữ liệu dùng chung. PostgreSQL chạy cục bộ thông qua Docker cũng được hỗ trợ cho mục đích phát triển và kiểm thử.

Các thay đổi cấu trúc cơ sở dữ liệu được quản lý thông qua SQL migrations.

## 8. Getting Started

### 8.1. Prerequisites

- Node.js và npm.
- Git.
- PostgreSQL hoặc tài khoản Supabase đã được cấu hình.
- Docker Desktop nếu sử dụng cơ sở dữ liệu cục bộ.
- Gemini API Key để sử dụng các chức năng AI.
- Tavily API Key nếu bật Web Search Fallback.
- PostgreSQL có hỗ trợ pgvector để sử dụng đầy đủ RAG.

### 8.2. Clone Repository

```bash
git clone https://github.com/Nguyennnm/SE.git
cd SE
```

### 8.3. Install Dependencies

```bash
npm --prefix backend ci
npm --prefix frontend ci
```

### 8.4. Environment Configuration

Tạo các file cấu hình từ [backend/.env.example](backend/.env.example) và [frontend/.env.example](frontend/.env.example).

**Backend configuration**

| Environment Variable | Purpose |
| --- | --- |
| `PORT` | Cổng Backend API. |
| `CLIENT_URL` | Địa chỉ Frontend. |
| `POSTGRES_HOST` | PostgreSQL host. |
| `POSTGRES_PORT` | PostgreSQL port. |
| `POSTGRES_USER` | Tài khoản PostgreSQL. |
| `POSTGRES_PASSWORD` | Mật khẩu PostgreSQL. |
| `POSTGRES_DB` | Tên database. |
| `DB_SSL` | Cấu hình kết nối SSL. |
| `AI_ENABLED` | Bật hoặc tắt trợ lý AI. |
| `GEMINI_API_KEY` | Gemini API Key. |
| `XKIRO_API_KEY` | XKiro API Key nếu sử dụng. |
| `AI_CHAT_PROVIDER` | Nhà cung cấp mô hình hội thoại. |
| `AI_CHAT_MODEL` | Mô hình sinh câu trả lời. |
| `AI_EMBEDDING_MODEL` | Mô hình sinh vector embeddings. |
| `AI_AGENT_ENABLED` | Bật hoặc tắt khả năng sử dụng công cụ. |
| `AI_WEB_SEARCH_ENABLED` | Bật hoặc tắt Web Search Fallback. |
| `TAVILY_API_KEY` | Tavily Search API Key. |

**Frontend configuration**

```dotenv
VITE_API_URL=http://localhost:5000/api
```

Đối với cơ sở dữ liệu dùng chung, xem [hướng dẫn kết nối Supabase](docs/database/SUPABASE_SHARED.md) và lấy thông tin kết nối qua kênh nội bộ của nhóm. Thành viên dùng database chung đã được cập nhật không cần chạy lại setup/import hoặc seed.

### 8.5. Database Migration

Nếu sử dụng một database local mới, xem [hướng dẫn khởi tạo database](docs/database/README_PA4.md) để thiết lập schema nền và catalog. Docker Compose hiện sử dụng PostgreSQL 16 Alpine; cần bảo đảm PostgreSQL có extension pgvector trong schema `extensions` trước khi áp dụng migration RAG.

Sau khi thiết lập schema nền và catalog, kiểm tra danh sách migrations:

```bash
npm --prefix backend run db:migrate -- --list
```

Sao lưu và kiểm tra trạng thái database trước khi cập nhật:

```bash
npm --prefix backend run db:backup
```

Áp dụng migrations khi đã xác nhận lịch sử migration của database phù hợp:

```bash
npm --prefix backend run db:migrate
```

Hệ thống lưu thông tin migration đã thực hiện trong bảng `schema_migrations`, sử dụng checksum để kiểm tra tính nhất quán của các file migration.

> **Lưu ý:** Không chạy lại script khởi tạo và import catalog trên database đang chứa dữ liệu cần giữ lại. Đối với database đã áp dụng migrations thủ công, cần đối chiếu lịch sử trước khi sử dụng migration runner.

### 8.6. Run the Application

Terminal 1 — Backend:

```bash
npm --prefix backend run dev
```

Terminal 2 — Frontend:

```bash
npm --prefix frontend run dev
```

| Service | URL |
| --- | --- |
| Frontend | http://localhost:5173 |
| Backend API | http://localhost:5000/api |
| Health Check | http://localhost:5000/api/health |

### 8.7. Run VNPay Sandbox

Để khởi động cổng thanh toán mô phỏng:

```bash
npm --prefix backend run sandbox:vnpay
```

Sandbox Dashboard:

```text
http://localhost:4242/dashboard
```

VNPay Sandbox cho phép mô phỏng các trường hợp thanh toán thành công, thất bại hoặc hủy giao dịch. Khách hàng có thể thực hiện thanh toán lại đối với đơn hàng đủ điều kiện.

### 8.8. Initialize the RAG Knowledge Base

Lập chỉ mục dữ liệu sản phẩm từ PostgreSQL:

```bash
cd backend
npx tsx scripts/rag-index.ts
```

**Tài khoản demo theo vai trò**

| Email | Vai trò |
| --- | --- |
| admin@techstore.vn | Quản trị viên (toàn quyền) |
| quanly@techstore.vn | Quản lý cửa hàng (báo cáo, khách hàng, duyệt kho, catalog) |
| banhang@techstore.vn | Nhân viên bán hàng (khách hàng, đơn hàng) |
| kho@techstore.vn | Nhân viên kho |
| khachhang@techstore.vn | Khách hàng |

Nhóm cung cấp mật khẩu khi demo. Để thao tác trong RAG Admin, dùng tài khoản có quyền quản lý AI.

**Nhập và lập chỉ mục chính sách cửa hàng**

1. Đăng nhập bằng tài khoản có quyền quản lý AI.
2. Trong trang quản trị, mở **Nguồn kiến thức AI** và chọn **Nhập nguồn**.
3. Điền **Tên nguồn**, **Mã nguồn** và chọn **Loại nguồn** là **Chính sách**.
4. Điền **Mã tài liệu** (ví dụ: `doi-tra`), **Tiêu đề tài liệu** và **Nội dung công khai**.
5. Bấm **Lưu tài liệu**.
6. Trong bảng nguồn kiến thức, bấm **Lập chỉ mục** ở dòng nguồn vừa cập nhật.
7. Chờ tác vụ hoàn thành, rồi thử hỏi chatbot về chính sách vừa nhập.

## 9. API Overview

| Endpoint | Responsibility |
| --- | --- |
| `/api/health` | Kiểm tra trạng thái hệ thống. |
| `/api/auth` | Xác thực và quản lý tài khoản cá nhân. |
| `/api/products` | Tra cứu sản phẩm. |
| `/api/search` | Tìm kiếm sản phẩm. |
| `/api/categories` | Danh mục sản phẩm. |
| `/api/brands` | Thương hiệu. |
| `/api/cart` | Quản lý giỏ hàng. |
| `/api/orders` | Quản lý đơn hàng và thanh toán. |
| `/api/promotions` | Khuyến mãi. |
| `/api/inventory` | Quản lý tồn kho. |
| `/api/customers` | Quản lý khách hàng. |
| `/api/admin` | Quản trị tài khoản và phân quyền. |
| `/api/reports` | Báo cáo và thống kê. |
| `/api/ai/chat` | Hội thoại với trợ lý AI. |
| `/api/ai/compare` | So sánh sản phẩm bằng AI. |
| `/api/ai/chat/actions` | Thực hiện hành động được xác nhận. |
| `/api/ai/admin` | Quản trị nguồn tri thức RAG. |

## 10. Testing

Hệ thống cung cấp các bài kiểm thử cho những nghiệp vụ chính và quá trình tích hợp giữa các thành phần.

```bash
# Build verification
npm --prefix frontend run build
npm --prefix backend run build

# Backend integration testing
npm --prefix backend run test:integration

# Authentication and authorization
npm --prefix backend run test:accounts

# Shopping cart
npm --prefix backend run test:cart-integration

# Payment
npm --prefix backend run test:vnpay

# AI Advisor
npm --prefix backend run ai:smoke-test
```

Các bài kiểm thử liên quan đến database cần được thực hiện trên môi trường kiểm thử phù hợp, tránh ảnh hưởng đến dữ liệu dùng chung.

## 11. Security & Reliability

Hệ thống triển khai các cơ chế:

- Xác thực người dùng và phân quyền theo vai trò.
- Kiểm tra quyền truy cập tại Backend API.
- Kiểm tra và xác thực dữ liệu đầu vào.
- Database transactions cho các nghiệp vụ cần tính nhất quán.
- Idempotency trong các luồng đặt hàng và thanh toán phù hợp.
- Xác thực chữ ký thông báo giao dịch thanh toán.
- Rate limiting đối với chatbot AI.
- Xác nhận trước khi chatbot thực hiện hành động thay đổi dữ liệu.
- Hạn chế gửi dữ liệu riêng tư qua Web Search.
- Quản lý thông tin nhạy cảm bằng biến môi trường.

Không đưa file `.env`, API key, mật khẩu hoặc bản sao lưu database vào Git.

## 12. Documentation

| Document | Description |
| --- | --- |
| [Frontend](frontend/README.md) | Hướng dẫn phát triển Frontend. |
| [Database](docs/database/README_PA4.md) | Thiết kế database và dữ liệu catalog ban đầu. |
| [Supabase Shared Database](docs/database/SUPABASE_SHARED.md) | Hướng dẫn sử dụng database dùng chung. |
| [Backup & Restore](docs/database/BACKUP_RESTORE.md) | Hướng dẫn sao lưu và khôi phục database. |
| [Accounts, RBAC & Reports](docs/integration/accounts-rbac-reports.md) | Tài khoản, phân quyền và báo cáo. |
| [Product Variants](docs/integration/product-variants.md) | Sản phẩm và biến thể SKU. |
| [Filter Quality](docs/integration/filter-quality.md) | Chất lượng bộ lọc sản phẩm. |
| [Search Demo](docs/integration/search-demo.md) | Tích hợp tìm kiếm sản phẩm. |

## 13. Contributors

Dự án được phát triển bởi nhóm sinh viên Trường Đại học Khoa học Tự nhiên, ĐHQG-HCM trong khuôn khổ môn học Nhập môn Công nghệ phần mềm.

Danh sách thành viên đóng góp: [GitHub Contributors](https://github.com/Nguyennnm/SE/graphs/contributors).

## 14. Disclaimer

TechStore được phát triển phục vụ mục đích học tập, nghiên cứu và trình diễn các giải pháp công nghệ phần mềm.

Dữ liệu sản phẩm, tồn kho, đơn hàng và giao dịch được sử dụng trong phạm vi mô phỏng. Hệ thống thanh toán Sandbox không xử lý giao dịch tài chính thực tế.

---

**TechStore — Bringing intelligent product discovery and store management together.**
