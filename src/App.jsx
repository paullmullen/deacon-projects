import ProjectSpecialAccess from "./ProjectSpecialAccess.jsx";
import DeaconMeetings from "./DeaconMeetings.jsx";
import PortfolioActivity from "./PortfolioActivity.jsx";
import PortfolioUpdate from "./PortfolioUpdate.jsx";
import ReferenceDocumentCard from "./ReferenceDocumentCard.jsx";
import { normalizeSteps, localDate } from "./nextSteps.js";
import LeadContact from "./LeadContact";
import ProjectNavigation from "./ProjectNavigation.jsx";
import { loadPortfolio } from "./loadPortfolio";
import { hasProjectEditorAccess, hasProjectReadAccess, roleLabel } from "./projectAccess.js";
import { useRecentComments, RecentCommentIndicator, RecentCommentsStatistic } from "./DashboardComments.jsx";
import ProjectBrief from "./ProjectBrief";
import ProjectAttachments, { downloadAttachment, loadProjectAttachments, useProjectAttachments } from "./ProjectAttachments";
import ProjectLeadField from "./ProjectLeadField";
import ProjectNotes, { loadProjectNotes } from "./ProjectNotes";
import ProjectOrderHandle from "./ProjectOrderHandle";
import { projectStatuses, compareProjects, reviewPackageProjects, isRepresentationOnly, safeDocumentUrl, reorderProjects } from "./projectPresentation";
import { createPortal } from "react-dom";
import "./ReviewPackage.css";
import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Form,
  Input,
  Layout,
  List,
  Row,
  Col,
  Statistic,
  Empty,
  Select,
  Space,
  Spin,
  Tag,
  Typography,
  Modal,
  App as AntApp,
  Tooltip,
} from "antd";
import {
  Link,
  Navigate,
  Route,
  Routes,
  useNavigate,
  useParams,
  useLocation,
} from "react-router-dom";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { AuthPage, MembershipStatus, AdminUsers } from "./Membership";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  serverTimestamp,
  updateDoc,
  writeBatch,
  runTransaction,
  deleteDoc,
  orderBy,
} from "firebase/firestore";
import { auth, db } from "./firebase";
const { Header, Content } = Layout;
const statuses = projectStatuses;
const remainingTime = (value, now = new Date()) => {
  if (!value) return "Ongoing";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return "";
  const target = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  );
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((target - today) / 86400000);
  if (days === 0) return "Due today";
  const absoluteDays = Math.abs(days);
  const amount =
    absoluteDays >= 60 ? Math.round(absoluteDays / 30.44) : absoluteDays;
  const unit = absoluteDays >= 60 ? "month" : "day";
  const duration = `${amount} ${unit}${amount === 1 ? "" : "s"}`;
  return days > 0 ? `${duration} remaining` : `${duration} overdue`;
};

const capitalBudgetUrl = "https://elmbrookchurch-my.sharepoint.com/:x:/g/personal/rheld_elmbrook_org/IQBDBKgsfLDoR6JVwCsc8s79AcS2Dm89FMkHGbgB1ThLuQk?e=wY3RIN&nav=MTVfe0VEMzVGOEE3LTQxMjYtRDA0OC04RTdFLTkwRTc4NENDMENGRH0";
const publicStatuses = ["draft", "proposed", "active", "closed"];
const statusSubtitles = {
  active: "These projects are currently in progress with a team assigned.",
  proposed: 'These projects are "ready to go" awaiting Elder approval.',
  draft: "These projects are being prepared for consideration, but are not yet ready for Elder consideration.",
  closed: "These projects are completed or closed for other reasons.",
};
const statusLabel = (status) =>
  status ? status[0].toUpperCase() + status.slice(1) : "Unknown";
const visibilityLabel = (visibility) =>
  visibility === "private" ? "Confidential" : "Public";
function useUser() {
  const [user, setUser] = useState(undefined);
  useEffect(() => onAuthStateChanged(auth, setUser), []);
  return user;
}
function useOrg(orgId, user) {
  const [state, setState] = useState({ loading: true, org: null, role: null, projectIds: [] });
  useEffect(() => {
    let active = true;
    setState({ loading: true, org: null, role: null, projectIds: [] });
    Promise.all([
      getDoc(doc(db, "organizations", orgId)),
      user
        ? getDoc(doc(db, "organizations", orgId, "members", user.uid))
        : Promise.resolve(null),
    ])
      .then(([o, m]) => {
        if (active)
          setState({
            loading: false,
            org: o.exists() ? o.data() : null,
            projectIds: m?.exists() && m.data().status !== "inactive" ? m.data().projectIds || [] : [],
            role: m?.exists() && m.data().status !== "inactive" ? m.data().role : null,
          });
      })
      .catch((error) => {
        console.error("Organization lookup failed:", {
          code: error.code,
          message: error.message,
          orgId,
          uid: user?.uid,
        });

        if (active) {
          setState({
            loading: false,
            org: null,
            role: null,
          });
        }
      });
    return () => {
      active = false;
    };
  }, [orgId, user?.uid]);
  return state;
}
function Shell({ user, children }) {
  const location = useLocation();
  const currentOrgId =
    location.pathname.match(/^\/org\/([^/]+)/)?.[1] || "elmbrook";
  return (
    <Layout className="shell">
      <Header className="top">
        <Link to={`/org/${currentOrgId}`} className="brand">
          Deacon Projects
        </Link>
        <Space>
          {user ? (
            <>
              <Typography.Text style={{ color: "white" }}>
                {user.displayName || user.email}
              </Typography.Text>
              <Button onClick={() => signOut(auth)}>Sign out</Button>
            </>
          ) : (
            <Link to={`/org/${currentOrgId}/login`}>
              <Button type="primary">Sign in / Register</Button>
            </Link>
          )}
        </Space>
      </Header>
      <Content className="content">{children}</Content>
    </Layout>
  );
}
function Home() {
  const [org, setOrg] = useState("elmbrook");
  const nav = useNavigate();
  return (
    <Card title="Open an organization">
      <Space.Compact style={{ width: "100%" }}>
        <Input
          value={org}
          onChange={(e) => setOrg(e.target.value)}
          placeholder="Organization ID"
        />
        <Button
          type="primary"
          onClick={() => nav("/org/" + encodeURIComponent(org.trim()))}
          disabled={!org.trim()}
        >
          Open
        </Button>
      </Space.Compact>
      <Typography.Paragraph type="secondary" style={{ marginTop: 16 }}>
        Try elmbrook after the organization has been provisioned. Public
        projects are available without sign-in.
      </Typography.Paragraph>
    </Card>
  );
}
function Dashboard({ user }) {
  const { message } = AntApp.useApp();
  const { orgId } = useParams();
  const { loading, org, role, projectIds } = useOrg(orgId, user);
  const [items, setItems] = useState([]);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [sort, setSort] = useState("priority");
  const [ordering, setOrdering] = useState(false);
  const [orderTarget, setOrderTarget] = useState(null);
  const [orderNotice, setOrderNotice] = useState("");
  const [showClosed, setShowClosed] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewStatuses, setReviewStatuses] = useState([]);
  const [reviewNotes, setReviewNotes] = useState(false);
  const [preparingPrint, setPreparingPrint] = useState(false);
  const [printProjects, setPrintProjects] = useState(null);

  useEffect(() => {
    if (!printProjects) return;
    const clear = () => setPrintProjects(null);
    window.addEventListener("afterprint", clear);
    const timer = window.setTimeout(() => window.print(), 250);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("afterprint", clear);
    };
  }, [printProjects]);

  useEffect(() => {
    if (loading) return;
    let live = true;
    setFetching(true);
    setItems([]);
    setError("");
    loadPortfolio(orgId, role, projectIds)
      .then(projects => { if (live) setItems(projects); })
      .catch((e) => {
        if (live) setError(e.message);
      })
      .finally(() => {
        if (live) setFetching(false);
      });
    return () => {
      live = false;
    };
  }, [orgId, role, loading, projectIds, user?.uid]);

  const comments = useRecentComments(orgId, items, role, user?.uid, projectIds);

  if (loading) return <Spin />;
  if (!org)
    return (
      <Alert type="warning" message="Organization not found or unavailable" />
    );

  const isMember = !!role;
  const canEdit = role === "editor" || role === "admin";
  // Defense in depth; Firestore rules independently enforce public access.
  const accessible = items.filter(
    (p) =>
      hasProjectReadAccess(role, projectIds, p, p.id) &&
      (isMember || publicStatuses.includes(p.status)),
  );
  const current = accessible.filter((p) => !p.archived);
  const archived = accessible.filter((p) => !!p.archived);
  const needle = search.trim().toLowerCase();
  const matches = (p) =>
    !needle ||
    [p.title, p.shortDescription, p.leadDeacon, p.projectSponsor].some(
      (value) =>
        String(value || "")
          .toLowerCase()
          .includes(needle),
    );
  const visible = current.filter(matches).sort((a, b) => compareProjects(a, b, sort));
  const count = (status) => current.filter((p) => p.status === status).length;

  const canReorder = canEdit && sort === "priority" && !needle && !ordering && !fetching && !error;
  const moveProject = async (sourceId, targetId, direction) => {
    if (!canReorder) return;
    const source = current.find(p => p.id === sourceId);
    if (!source || source.status === "closed") return;
    const group = current.filter(p => p.status === source.status).sort(compareProjects);
    const reordered = reorderProjects(group, sourceId, targetId, direction);
    if (!reordered || reordered.every((p, i) => p.id === group[i].id)) return;
    if (group.length > 450) { message.error("This group is too large to reorder in one save."); return; }
    setOrdering(true);
    setOrderNotice("Saving project order…");
    try {
      await runTransaction(db, async transaction => {
        const snapshots = await Promise.all(group.map(p => transaction.get(doc(db, "organizations", orgId, "projects", p.id))));
        snapshots.forEach((snapshot, index) => {
          const latest = snapshot.data();
          if (!snapshot.exists() || latest.status !== source.status || latest.archived ||
              (latest.priority ?? null) !== (group[index].priority ?? null)) {
            throw new Error("Project order changed in another session. Refresh the dashboard and try again.");
          }
        });
        reordered.forEach((p, index) => transaction.update(doc(db, "organizations", orgId, "projects", p.id), {
          priority: index + 1, updatedAt: serverTimestamp(), updatedBy: user.uid,
        }));
      });
      const priorities = new Map(reordered.map((p, i) => [p.id, i + 1]));
      setItems(previous => previous.map(p => priorities.has(p.id) ? { ...p, priority: priorities.get(p.id) } : p));
      setOrderNotice(`Saved project order. ${source.title || "Project"} is now position ${reordered.findIndex(p => p.id === sourceId) + 1}.`);
    } catch (error) {
      setOrderNotice("Project order was not saved.");
      message.error(error.message);
    } finally { setOrdering(false); }
  };

  const projectCard = (p) => !isMember && p.status === "draft" ? (
    <Card key={p.id} size="small"><Typography.Text strong style={{ fontSize: 16 }}>{p.title || "Untitled project"}</Typography.Text></Card>
  ) : (
    <Card key={p.id} data-project-id={p.id} data-project-status={p.status} className={orderTarget === p.id ? "project-order-target" : ""} size="small" hoverable style={{ height: "100%", ...(isRepresentationOnly(p) ? { background: "#eaf4fb", borderColor: "#91bdd9" } : {}) }}>
      {canEdit && p.status !== "closed" && !p.archived && (
        <ProjectOrderHandle project={p} disabled={!canReorder} onMove={moveProject} onTarget={setOrderTarget} />
      )}
      <Space direction="vertical" size={6} style={{ width: canEdit && p.status !== "closed" && !p.archived ? "calc(100% - 38px)" : "100%" }}>
        <Space wrap size={4}>
          {isMember && (
            <Tag color={p.visibility === "private" ? "gold" : "default"}>
              {visibilityLabel(p.visibility)}
            </Tag>
          )}
          {isRepresentationOnly(p) && <Tag color="blue">Deacon Participation Only</Tag>}
          {p.statusNote && <Tag>{p.statusNote}</Tag>}
        </Space>
        <Link
          to={`/org/${orgId}/projects/${p.id}`}
          state={{ portfolio: { search, sort, showClosed, showArchived } }}
          style={{ fontSize: 16, fontWeight: 600 }}
        >
          {p.title || "Untitled project"}
        </Link>
        {p.shortDescription && (
          <Typography.Paragraph
            ellipsis={{ rows: 2 }}
            style={{ marginBottom: 0 }}
          >
            {p.shortDescription}
          </Typography.Paragraph>
        )}
        {hasProjectEditorAccess(role, projectIds, p, p.id) && <RecentCommentIndicator orgId={orgId} projectId={p.id} notes={comments.notes.filter(note => note.projectId === p.id)} />}
        <Typography.Text type="secondary">
          Lead: <LeadContact orgId={orgId} projectId={p.id} project={p} />
        </Typography.Text>
        {p.targetDate && (
          <Space direction="vertical" size={0}>
            <Typography.Text type="secondary">
              Target: {p.targetDate}
            </Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {remainingTime(p.targetDate)}
            </Typography.Text>
          </Space>
        )}
      </Space>
    </Card>
  );

  return (
    <div className="dashboard-layout">
      <div>
        <Typography.Title style={{ marginBottom: 4 }}>
          {org.name || orgId}
        </Typography.Title>
        <Typography.Text type="secondary">
          Deacon Portal ·{" "}
          {isMember ? `Member view (${roleLabel(role)})` : "Public view"}
        </Typography.Text>
      </div>
      <nav className="dashboard-section-nav" aria-label="Portal sections">
        {isMember && orgId === "elmbrook" && <a href="#dashboard-budget">Reference Documents</a>}
        <a href="#dashboard-meetings">Meeting Agendas</a>
        <a href="#dashboard-projects">Projects</a>
      </nav>
      {role === "admin" && (
        <div style={{ textAlign: "right" }}>
          <Link to={`/org/${orgId}/admin/users`}>
            <Button>Manage users</Button>
          </Link>
        </div>
      )}
      <MembershipStatus orgId={orgId} user={user} role={role} />
      {isMember && orgId === "elmbrook" && (
        <section aria-labelledby="dashboard-budget">
          <Typography.Title level={2} id="dashboard-budget" className="dashboard-section-heading" tabIndex={-1}>
            Reference Documents
          </Typography.Title>
          <div className="dashboard-reference-documents">
            <Card size="small">
              <a href={capitalBudgetUrl} target="_blank" rel="noopener noreferrer">
                Capital Budget <span aria-hidden="true">↗</span>
              </a>
            </Card>
            <ReferenceDocumentCard title="Constitution" canUpload={role === "admin"} />
            <ReferenceDocumentCard title="Bylaws" canUpload={role === "admin"} />
          </div>
        </section>
      )}
      <section aria-labelledby="dashboard-meetings" style={{ borderTop: "1px solid #d9d9d9", paddingTop: 20 }}>
        <Typography.Title level={2} id="dashboard-meetings" className="dashboard-section-heading" tabIndex={-1}>Meeting Agendas</Typography.Title>
        <DeaconMeetings key={`${orgId}/${user?.uid || "public"}/${role || "public"}/${(projectIds || []).join(",")}`} orgId={orgId} role={role} projects={accessible} />
      </section>
      <Typography.Title level={2} id="dashboard-projects" className="dashboard-section-heading" tabIndex={-1} style={{ borderTop: "1px solid #d9d9d9", paddingTop: 20, margin: 0 }}>
        Projects
      </Typography.Title>
      {canEdit ? (
        <PortfolioActivity key={`${orgId}/${user?.uid}/${role}`} orgId={orgId} uid={user?.uid} role={role}
          projects={current} fetching={fetching} />
      ) : (
        <Row gutter={[12, 12]}>
          {statuses

            .map((status) => (
              <Col xs={12} sm={6} lg={{ flex: "1 1 0" }} key={status}>
                <Card size="small">
                  <Statistic title={statusLabel(status)} value={count(status)} />
                </Card>
              </Col>
            ))}
          {role === "special_access" && <RecentCommentsStatistic orgId={orgId} projects={accessible} state={comments} fetching={fetching} />}
        </Row>
      )}
      <div style={{ borderTop: "1px solid #d9d9d9", marginTop: 6, paddingTop: 24, display: "flex", justifyContent: "center" }}>
        <Space wrap style={{ justifyContent: "center" }}>
        <Input.Search
          allowClear
          placeholder="Search projects"
          aria-label="Search projects"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ width: 260, maxWidth: "100%" }}
        />
        <Space>
          <Typography.Text>Sort within status:</Typography.Text>
          <Select aria-label="Sort projects within status" value={sort} onChange={setSort}
            style={{ width: 170 }} options={[
              { value: "priority", label: "Priority order" },
              { value: "title", label: "Project title (A–Z)" },
            ]} />
        </Space>
        {role === "admin" && user && <PortfolioUpdate key={`${orgId}/${user.uid}`} orgId={orgId} user={user} projects={current} disabled={fetching || ordering || !!error} />}
        {isMember && (
          <Button disabled={ordering} onClick={() => { setReviewStatuses([]); setReviewNotes(false); setReviewOpen(true); }}>
            Print a Review Package
          </Button>
        )}
        {canEdit && (
          <Link to={`/org/${orgId}/new`}>
            <Button type="primary">Draft a new project</Button>
          </Link>
        )}
        {isMember && archived.length > 0 && (
          <Button onClick={() => setShowArchived((value) => !value)}>
            {showArchived
              ? "Hide archived proposals"
              : `Archived proposals (${archived.length})`}
          </Button>
        )}
        </Space>
      </div>
      <div>
      {canEdit && <Typography.Paragraph id="project-order-help" type="secondary" style={{ marginBottom: 0 }}>
        Drag the dotted handles to reorder projects within a status group. Changes save automatically. Keyboard: focus a handle and use arrow keys.
        {(needle || sort !== "priority") && " Clear search and choose Priority order to enable reordering."}
      </Typography.Paragraph>}
      <div role="status" aria-live="polite">{orderNotice}</div>
      </div>
      <Modal
        title="Print a Review Package"
        open={reviewOpen && isMember}
        onCancel={() => setReviewOpen(false)}
        okText="Print / Save as PDF"
        okButtonProps={{ disabled: !reviewStatuses.length || fetching || ordering || !!error }}
        confirmLoading={preparingPrint}
        onOk={async () => {
          const chosen = reviewPackageProjects(current, reviewStatuses);
          if (!chosen.length) {
            message.info("No projects match the selected categories.");
            return;
          }
          setPreparingPrint(true);
          try {
            const prepared = await Promise.all(chosen.map(async project => ({
              ...project, printAttachments: await loadProjectAttachments(orgId,project.id),
              printNotes: reviewNotes && hasProjectEditorAccess(role, projectIds, project, project.id) ? await loadProjectNotes(orgId,project.id) : null,
            })));
            setReviewOpen(false);
            setPrintProjects(prepared);
          } catch (e) { message.error(`Could not load notes: ${e.message}`); }
          finally { setPreparingPrint(false); }
        }}
      >
        <Typography.Paragraph>Select the project categories to include.</Typography.Paragraph>
        <Checkbox.Group
          value={reviewStatuses}
          onChange={setReviewStatuses}
          style={{ display: "flex", flexDirection: "column", gap: 12 }}
          options={[
            { label: "Draft", value: "draft" },
            { label: "Proposed", value: "proposed" },
            { label: "Active", value: "active" },
          ]}
        />
        {(canEdit || role === "special_access") && <Checkbox checked={reviewNotes} onChange={e => setReviewNotes(e.target.checked)} style={{ marginTop: 16 }}>Include comments / meeting notes</Checkbox>}
        <Typography.Paragraph type="secondary" style={{ marginTop: 16 }}>
          Closed projects are excluded. Each project starts on a new page.
          Confidential projects are marked individually. Briefs follow the saved dashboard order within each status. Search and title sorting do not change the package order.
        </Typography.Paragraph>
      </Modal>
      {printProjects && isMember && createPortal(
        <div className="review-package-print" aria-label="Project review package">
          {printProjects.map((project) => (
            <div className={"review-package-item" +
              (project.visibility !== "public" ? " review-package-confidential" : "")}
              key={project.id}>
              <ProjectBrief orgId={orgId} projectId={project.id} project={project} attachments={project.printAttachments} notes={project.printNotes} orgName={org?.name || "Deacons"} />
            </div>
          ))}
        </div>,
        document.body
      )}
      {error && (
        <Alert
          type="error"
          showIcon
          message="Unable to load projects"
          description={error}
        />
      )}
      {fetching ? (
        <Spin />
      ) : (
        <>
          {statuses

            .map((status) => {
              const group = visible.filter((p) => p.status === status);
              if (status === "closed" && !showClosed && !needle) {
                return (
                  <Card key={status} size="small">
                    <Space wrap>
                      <Typography.Title level={4} style={{ margin: 0 }}>
                        Closed ({count("closed")})
                      </Typography.Title>
                      <Button onClick={() => setShowClosed(true)}>
                        Show closed projects
                      </Button>
                    </Space>
                    <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>{statusSubtitles.closed}</Typography.Paragraph>
                  </Card>
                );
              }
              return (
                <section
                  key={status}
                  aria-label={`${statusLabel(status)} projects`}
                >
                  <Typography.Title level={4}>
                    {statusLabel(status)} (
                    {needle ? group.length : count(status)})
                  </Typography.Title>
                  <Typography.Paragraph type="secondary">{statusSubtitles[status]}</Typography.Paragraph>
                  {group.length ? (
                    <Row gutter={[12, 12]}>
                      {group.map((p) => (
                        <Col key={p.id} xs={24} md={12} xl={8}>
                          {projectCard(p)}
                        </Col>
                      ))}
                    </Row>
                  ) : (
                    <Empty
                      image={Empty.PRESENTED_IMAGE_SIMPLE}
                      description="No projects to show"
                    />
                  )}
                  {status === "closed" && !needle && (
                    <Button type="link" onClick={() => setShowClosed(false)}>
                      Collapse closed projects
                    </Button>
                  )}
                </section>
              );
            })}
          {isMember && showArchived && (
            <section aria-label="Archived proposals">
              <Typography.Title level={4}>
                Archived proposals ({archived.filter(matches).length})
              </Typography.Title>
              <Row gutter={[12, 12]}>
                {archived.filter(matches).sort((a, b) => compareProjects(a, b, sort)).map((p) => (
                  <Col key={p.id} xs={24} md={12} xl={8}>
                    {projectCard(p)}
                  </Col>
                ))}
              </Row>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function NewDraft({ user }) {
  const { message } = AntApp.useApp();
  const { orgId } = useParams();
  const { loading, role } = useOrg(orgId, user);
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  if (loading) return <Spin />;
  if (!user || !["editor", "admin"].includes(role))
    return <Alert type="warning" message="Editor access required" />;
  const save = async (v) => {
    setBusy(true);
    try {
      const d = await addDoc(
        collection(db, "organizations", orgId, "projects"),
        {
          title: v.title.trim(),
          shortDescription: v.shortDescription || "",
          status: "draft",
          visibility: "private",
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(), updatedBy: user.uid,
        },
      );
      nav(`/org/${orgId}/projects/${d.id}`);
    } catch (e) {
      message.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Create confidential draft">
      <Form layout="vertical" onFinish={save}>
        <Form.Item
          label="Project title"
          name="title"
          rules={[{ required: true, max: 160 }]}
        >
          <Input />
        </Form.Item>
        <Form.Item label="Short description" name="shortDescription">
          <Input.TextArea rows={4} maxLength={500} showCount />
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={busy}>
          Save draft
        </Button>
      </Form>
    </Card>
  );
}
const deliverableCategories = [
  "Research report / assessment",
  "Recommendation / proposal",
  "Project plan",
  "Project management / coordination",
  "Implemented solution",
  "Ongoing operational responsibility",
  "Other",
];
const sectionGuidance = {
  "Project overview": "What is this project, and why does it matter?",
  "Leadership and stakeholders": "Who is leading, sponsoring, and participating?",
  "Schedule and outcomes": "What should the team deliver, and when?",
  "Assumptions and barriers": "What must be true, and what might prevent success?",
  "Progress and decisions": "What has happened, and what needs to happen next?",
  "Supporting documents": "Attach files to this project or link to documents hosted elsewhere.",
};
const briefSections = [
  {
    title: "Project overview",
    fields: [
      ["title", "Project title", "short"],
      ["shortDescription", "Short description", "long", 500],
      ["longDescription", "Detailed description and scope (optional)", "long"],
      ["purpose", "Why this matters", "long", 500],
      ["scope", "Out of scope", "long", 500],
    ],
  },
  {
    title: "Leadership and stakeholders",
    fields: [
      ["leadDeacon", "Project lead", "short"],
      ["projectSponsor", "Project sponsor(s)", "long", 500],
      [
        "stakeholders",
        "Key stakeholders (name — role, one per line)",
        "long",
        1000,
      ],
      ["teamMembers", "Project team members (one per line)", "long", 1000],
    ],
  },
  {
    title: "Schedule and outcomes",
    fields: [
      ["statusNote", "Status note (e.g. On schedule)", "short", 100],
      ["kickoffDate", "Commissioned / kickoff date (YYYY-MM-DD)", "date"],
      ["targetDate", "Expected completion date (YYYY-MM-DD)", "date"],
      ["actualDate", "Actual completion date (YYYY-MM-DD)", "date"],
      ["nextReviewDate", "Next review date (YYYY-MM-DD)", "date"],
      ["expectedOutcome", "Describe the expected deliverable", "long", 1000],
    ],
  },
  {
    title: "Assumptions and barriers",
    fields: [["barriers", "Barriers, blockers and dependencies", "long", 1000]],
  },
  {
    title: "Progress and decisions",
    fields: [
      ["accomplishments", "Accomplishments / progress", "long", 1000],
      ["decisionsNeeded", "Decisions or help needed", "long", 1000],
    ],
  },
  { title: "Supporting documents", fields: [["links", "Other supporting links (optional)", "long", 4000]] },
];
// Structured tables. Existing plain-text fields are preserved for compatibility.
const legacyRows = (text, field) =>
  (text || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) =>
      field === "assumptions"
        ? { assumption: line, status: "Unverified" }
        : { action: line, owner: "" },
    );
const cleanRows = (rows, columns) =>
  (rows || [])
    .map((row) =>
      Object.fromEntries(
        columns.map((key) => [key, (row?.[key] || "").trim()]),
      ),
    )
    .filter((row) => columns.some((key) => row[key]));
const sameRows = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);

function NextStepsEditor() {
  const form = Form.useFormInstance();
  return <Form.List name="nextStepsTable">{(fields, { add, remove }) => <Space direction="vertical" style={{ width: "100%" }}>
    {fields.map(({ key, name }) => <div key={key} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "start" }}>
      <Form.Item name={[name, "action"]} rules={[{ max: 500 }]} style={{ flex: "2 1 240px", marginBottom: 4 }}><Input aria-label="Next step action" placeholder="Action" maxLength={500} /></Form.Item>
      <Form.Item name={[name, "owner"]} rules={[{ max: 160 }]} style={{ flex: "1 1 150px", marginBottom: 4 }}><Input aria-label="Next step owner" placeholder="Owner" maxLength={160} /></Form.Item>
      <Form.Item name={[name, "expectedDate"]} label="Expected completion" style={{ marginBottom: 4 }}><Input type="date" aria-label="Expected completion" /></Form.Item>
      <Form.Item name={[name, "completed"]} valuePropName="checked" style={{ marginBottom: 4 }}><Checkbox onChange={event => form.setFieldValue(["nextStepsTable", name, "completedDate"], event.target.checked ? localDate() : "")}>Done</Checkbox></Form.Item>
      <Form.Item name={[name, "completedDate"]} hidden><Input /></Form.Item>
      <Button danger onClick={() => remove(name)}>Remove</Button>
    </div>)}
    {fields.length < 30 && <Button onClick={() => add({ completed: false })}>+ Add next step</Button>}
  </Space>}</Form.List>;
}

function RowEditor({ name, columns }) {
  return (
    <Form.List name={name}>
      {(fields, { add, remove }) => (
        <Space direction="vertical" style={{ width: "100%" }}>
          {fields.map(({ key, name: rowIndex, ...rest }) => (
            <Space key={key} align="start" wrap>
              {columns.map((column) => (
                <Form.Item
                  {...rest}
                  key={column.key}
                  name={[rowIndex, column.key]}
                  rules={[
                    {
                      max: column.max,
                      message: `Maximum ${column.max} characters`,
                    },
                  ]}
                  style={{ marginBottom: 4, minWidth: column.width || 180 }}
                >
                  {column.options ? (
                    <Select
                      placeholder={column.title}
                      options={column.options}
                      style={{ minWidth: 180 }}
                    />
                  ) : (
                    <Input placeholder={column.title} maxLength={column.max} />
                  )}
                </Form.Item>
              ))}
              <Button danger onClick={() => remove(rowIndex)}>
                Remove
              </Button>
            </Space>
          ))}
          {fields.length < 30 && (
            <Button onClick={() => add()}>+ Add row</Button>
          )}
        </Space>
      )}
    </Form.List>
  );
}
const briefKeys = briefSections.flatMap((s) => s.fields.map((f) => f[0]));
function Project({ user }) {
  const { message } = AntApp.useApp();
  const { orgId, projectId } = useParams();
  const nav = useNavigate();
  const { loading: orgLoading, role, org, projectIds } = useOrg(orgId, user);
  const location = useLocation();
  const [project, setProject] = useState(undefined);
  const canReadNotes = hasProjectEditorAccess(role, projectIds, project, projectId);
  useEffect(() => {
    if (canReadNotes && window.location.hash === "#comments") {
      const frame = window.requestAnimationFrame(() => document.getElementById("comments")?.scrollIntoView());
      return () => window.cancelAnimationFrame(frame);
    }
  }, [canReadNotes, project]);
  const attachmentState = useProjectAttachments(orgId, projectId, !!project, user?.uid);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [includeNotes, setIncludeNotes] = useState(false);
  const [printNotes, setPrintNotes] = useState(null);
  const [preparingPrint, setPreparingPrint] = useState(false);
  const [printReady, setPrintReady] = useState(false);
  useEffect(() => {
    if (!printReady) return;
    const clear = () => { setPrintReady(false); setPrintNotes(null); };
    window.addEventListener("afterprint", clear);
    const timer = window.setTimeout(() => window.print(), 250);
    return () => { window.clearTimeout(timer); window.removeEventListener("afterprint", clear); };
  }, [printReady]);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState([]);
  const [action, setAction] = useState(null);
  const [actionForm] = Form.useForm();
  const [form] = Form.useForm();
  useEffect(() => {
    let live = true;
    setProject(undefined);
    getDoc(doc(db, "organizations", orgId, "projects", projectId))
      .then((s) => {
        if (live) setProject(s.exists() ? s.data() : null);
      })
      .catch((e) => {
        if (live) {
          setProject(null);
          setError(e.message);
        }
      });
    return () => {
      live = false;
    };
  }, [orgId, projectId, user?.uid]);
  useEffect(() => {
    if (!role || !hasProjectReadAccess(role, projectIds, project, projectId)) {
      setHistory([]);
      return;
    }
    let live = true;
    getDocs(
      query(
        collection(
          db,
          "organizations",
          orgId,
          "projects",
          projectId,
          "history",
        ),
        orderBy("at", "desc"),
      ),
    )
      .then((s) => {
        if (live) setHistory(s.docs.map((d) => ({ id: d.id, ...d.data() })));
      })
      .catch((e) => console.error("History read failed", e));
    return () => {
      live = false;
    };
  }, [orgId, projectId, role, projectIds, project?.visibility, project?.status, project?.archived]);
  const transition = async (values) => {
    if (!user || !project || busy) return;
    setBusy(true);
    const projectRef = doc(db, "organizations", orgId, "projects", projectId);
    try {
      if (action === "delete") {
        await deleteDoc(projectRef);
        message.success("Draft deleted");
        nav(`/org/${orgId}`);
        return;
      }
      const transitions = {
        propose: ["draft", "proposed"],
        withdraw: ["proposed", "draft"],
        activate: ["proposed", "active"],
        close: ["active", "closed"],
      };
      const target = transitions[action];
      if (!target && action !== "archive") throw new Error("Invalid action");
      if (target && project.status !== target[0])
        throw new Error("Project status has changed; refresh and retry.");
      if (action === "archive" && project.status !== "proposed")
        throw new Error("Only proposed projects can be archived.");
      const eventRef = doc(collection(projectRef, "history"));
      const patch = { updatedAt: serverTimestamp(), updatedBy: user.uid, lastEventId: eventRef.id };
      if (target) patch.status = target[1];
      if (action === "archive") patch.archived = true;
      if (action === "close") {
        if (!values.outcome || !values.lessonsLearned?.trim())
          throw new Error("Outcome and lessons learned are required.");
        patch.evaluation = {
          outcome: values.outcome,
          lessonsLearned: values.lessonsLearned.trim(),
          whatDifferently: values.whatDifferently?.trim() || "",
          followUps: values.followUps?.trim() || "",
        };
        patch.closedBy = user.uid;
        patch.closedAt = serverTimestamp();
      }
      const event = {
        action,
        fromStatus: project.status,
        toStatus: target ? target[1] : project.status,
        actorUid: user.uid,
        at: serverTimestamp(),
        ...(action === "close" ? { evaluation: patch.evaluation } : {}),
      };
      const batch = writeBatch(db);
      batch.update(projectRef, patch);
      batch.set(eventRef, event);
      await batch.commit();
      setProject((p) => ({ ...p, ...patch, updatedAt: p.updatedAt }));
      setAction(null);
      actionForm.resetFields();
      message.success("Project updated");
    } catch (e) {
      console.error("Lifecycle action failed:", e);
      message.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  if (project === undefined) return <Spin />;
  if (!project)
    return (
      <Alert
        type="warning"
        message="Project not available"
        description={error || "Not found or access denied"}
      />
    );
  const canEdit =
    hasProjectEditorAccess(role, projectIds, project, projectId) &&
    project.status !== "closed" &&
    !project.archived;
  const beginEdit = () => {
    const existing = Object.fromEntries(
      briefKeys.map((k) => [k, project[k] || ""]),
    );
    if (project.deliverables?.trim()) {
      existing.expectedOutcome = [
        project.expectedOutcome,
        `Deliverables: ${project.deliverables}`,
      ]
        .filter(Boolean)
        .join("\n\n");
    }
    form.setFieldsValue({
      ...existing,
      projectLeadUid: project.projectLeadUid || undefined,
      deliverableCategories: Array.isArray(project.deliverableCategories) ? project.deliverableCategories : [],
      visibility: project.visibility || "private",
      deaconRole: project.deaconRole || "leadership",
      supportingDocuments: Array.isArray(project.supportingDocuments) ? project.supportingDocuments : [],
      assumptionsTable:
        project.assumptionsTable ||
        legacyRows(project.assumptions, "assumptions"),
      nextStepsTable:
        normalizeSteps(project.nextStepsTable || legacyRows(project.nextSteps, "nextSteps")),
    });
    setEditing(true);
  };
  const save = async (values) => {
    setBusy(true);
    const fields = Object.fromEntries(
      briefKeys.map((k) => [k, (values[k] || "").trim()]),
    );
    const supportingDocuments = (values.supportingDocuments || []).map(row => {
      const title = (row.title || "").trim();
      const description = (row.description || "").trim();
      const url = (row.url || "").trim();
      const existing = (project.supportingDocuments || []).find(d => d.url === url);
      return { ...existing, title, description, url, addedBy: existing?.addedBy || user.displayName || user.email || user.uid, dateAdded: existing?.dateAdded || new Date().toISOString() };
    });
    const presentation = { deaconRole: values.deaconRole || "leadership", supportingDocuments, projectLeadUid: values.projectLeadUid || "" };
    const selectedDeliverables = (values.deliverableCategories || []).filter((category) => deliverableCategories.includes(category));
    const assumptionsTable = cleanRows(values.assumptionsTable, [
      "assumption",
      "status",
    ]);
    const nextStepsTable = normalizeSteps(values.nextStepsTable);
    const progressKeys = ["accomplishments", "decisionsNeeded"];
    const progressChanged =
      progressKeys.some((key) => fields[key] !== (project[key] || "")) ||
      !sameRows(
        nextStepsTable,
        normalizeSteps(project.nextStepsTable || legacyRows(project.nextSteps, "nextSteps")),
      ) ||
      !sameRows(
        assumptionsTable,
        project.assumptionsTable ||
          legacyRows(project.assumptions, "assumptions"),
      );
    const legacyDeliverables = project.deliverables?.trim()
      ? { deliverables: "" }
      : {};
    const meaningfulChanged = progressChanged || Object.entries({
      ...fields, ...presentation, deliverableCategories: selectedDeliverables, visibility: values.visibility,
    }).some(([key, value]) => {
      const fallback = Array.isArray(value) ? [] : key === 'deaconRole' ? 'leadership' : '';
      return JSON.stringify(value ?? fallback) !== JSON.stringify(project[key] ?? fallback);
    });
    const briefStamp = meaningfulChanged ? { briefEditedAt: serverTimestamp() } : {};
    const progressStamp = progressChanged
      ? { progressEditedAt: serverTimestamp() }
      : {};
    try {
      await updateDoc(doc(db, "organizations", orgId, "projects", projectId), {
        ...fields,
        ...presentation,
        deliverableCategories: selectedDeliverables,
        assumptionsTable,
        nextStepsTable,
        ...legacyDeliverables,
        ...progressStamp,
        ...briefStamp,
        visibility: values.visibility,
        updatedAt: serverTimestamp(), updatedBy: user.uid,
      });
      setProject((p) => ({
        ...p,
        ...fields,
        ...presentation,
        deliverableCategories: selectedDeliverables,
        assumptionsTable,
        nextStepsTable,
        ...legacyDeliverables,
        ...(progressChanged ? { progressEditedAt: new Date() } : {}),
        ...(meaningfulChanged ? { briefEditedAt: new Date() } : {}),
        visibility: values.visibility,
      }));
      setEditing(false);
      message.success("Project brief saved");
    } catch (e) {
      console.error("Project brief save failed:", e.code, e.message);
      message.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <ProjectNavigation orgId={orgId} projectId={projectId} role={role} projectIds={projectIds} loading={orgLoading} userId={user?.uid} context={location.state?.portfolio} disabled={editing || busy}>
    <div style={{ width: "100%" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
          marginBottom: 20,
        }}
      >
        <Link to={`/org/${orgId}`}>← Portfolio</Link>
        <Space wrap style={{ justifyContent: "flex-end" }}>
          {!editing && canEdit && (
            <Button type="primary" onClick={beginEdit}>
              Edit brief
            </Button>
          )}
          {!editing && (
            <Button onClick={() => { setIncludeNotes(false); setPrintOpen(true); }}>Print / Save as PDF</Button>
          )}
          {!editing && canEdit && project.status === "draft" && (
            <>
              <Tooltip title="Move this draft to Proposed status for Council review. This does not approve the project or change its visibility.">
                <Button onClick={() => setAction("propose")}>
                  Submit as Proposal
                </Button>
              </Tooltip>{" "}
              <Button danger onClick={() => setAction("delete")}>
                Delete draft
              </Button>
            </>
          )}
          {!editing && canEdit && project.status === "proposed" && (
            <>
              <Button onClick={() => setAction("withdraw")}>
                Return to draft
              </Button>
              <Button type="primary" onClick={() => setAction("activate")}>
                Activate
              </Button>
              <Button onClick={() => setAction("archive")}>Archive</Button>
            </>
          )}
          {!editing && canEdit && project.status === "active" && (
            <Button type="primary" onClick={() => setAction("close")}>
              Close project
            </Button>
          )}
        </Space>
      </div>
      <Modal title="Print project brief" open={printOpen} onCancel={() => setPrintOpen(false)}
        okText="Print / Save as PDF" confirmLoading={preparingPrint}
        onOk={async () => {
          setPreparingPrint(true);
          try {
            if (attachmentState.loading || attachmentState.error) throw new Error("Wait for project attachments to load before printing.");
            setPrintNotes(includeNotes && canReadNotes ? await loadProjectNotes(orgId, projectId) : null);
            setPrintOpen(false); setPrintReady(true);
          } catch (e) { message.error(`Could not load notes: ${e.message}`); }
          finally { setPreparingPrint(false); }
        }}>
        <Typography.Paragraph>Print the project brief or save it as a PDF.</Typography.Paragraph>
        {canReadNotes && <Checkbox checked={includeNotes} onChange={e => setIncludeNotes(e.target.checked)}>Include comments / meeting notes</Checkbox>}
      </Modal>
      <Modal
        title={
          {
            propose: "Propose project",
            withdraw: "Return to draft",
            activate: "Activate project",
            close: "Close project",
            archive: "Archive proposal",
            delete: "Delete draft",
          }[action] || ""
        }
        open={!!action}
        onCancel={() => {
          setAction(null);
          actionForm.resetFields();
        }}
        onOk={() => actionForm.submit()}
        okButtonProps={{ loading: busy, danger: action === "delete" }}
        okText="Confirm"
      >
        <Form form={actionForm} layout="vertical" onFinish={transition}>
          {action === "close" ? (
            <>
              <Form.Item
                name="outcome"
                label="Outcome"
                rules={[{ required: true }]}
              >
                <Select
                  options={[
                    "Successful",
                    "Partially Successful",
                    "Unsuccessful",
                    "Discontinued",
                  ].map((v) => ({ value: v, label: v }))}
                />
              </Form.Item>
              <Form.Item
                name="lessonsLearned"
                label="Lessons learned"
                rules={[{ required: true, whitespace: true }]}
              >
                <Input.TextArea rows={4} maxLength={4000} />
              </Form.Item>
              <Form.Item
                name="whatDifferently"
                label="What would we do differently? (optional)"
              >
                <Input.TextArea rows={2} />
              </Form.Item>
              <Form.Item name="followUps" label="Follow-up actions (optional)">
                <Input.TextArea rows={2} />
              </Form.Item>
            </>
          ) : (
            <Typography.Paragraph>
              {action === "delete"
                ? "This permanently deletes the draft and its history. This cannot be undone."
                : "Confirm this project lifecycle change."}
            </Typography.Paragraph>
          )}
        </Form>
      </Modal>
      <Space size="small" wrap style={{ marginBottom: 12 }}>
        <Tag bordered={false} style={{ textTransform: "capitalize" }}>
          {project.status}
        </Tag>
        <Tag bordered={false}>{visibilityLabel(project.visibility)}</Tag>
        {project.archived && <Tag bordered={false}>Archived</Tag>}
      </Space>
      {editing ? (
        <Card title={
          <div style={{ whiteSpace: "normal", padding: "12px 0" }}>
            <div style={{ fontSize: 12, color: "#53697a", marginBottom: 4 }}>Edit project brief</div>
            <Typography.Title level={3} style={{ margin: 0, overflowWrap: "anywhere" }}>
              {project.title || "Untitled project"}
            </Typography.Title>
          </div>
        }>
          <Form
            form={form}
            layout="vertical"
            onFinish={save}
            onFinishFailed={() =>
              message.warning("Please correct the highlighted fields.")
            }
          >
            <Form.Item
              name="visibility"
              label="Project visibility"
              rules={[{ required: true }]}
              extra="Public draft titles appear on the portfolio, but signing in as an organization member is required to open them. Confidential projects remain restricted."
            >
              <Select disabled={role === "special_access"}
                options={[
                  {
                    value: "private",
                    label: "Confidential — Elders and Deacons only",
                  },
                  {
                    value: "public",
                    label:
                      "Public — anyone with the link can view.",
                  },
                ]}
              />
            </Form.Item>
            <Form.Item name="deaconRole"
              getValueProps={(value) => ({ checked: value === "representation" })}
              getValueFromEvent={(event) => event.target.checked ? "representation" : "leadership"}
              extra="Check when Deacons participate but do not lead. The project brief and review package will include only Project overview and Leadership and stakeholders (sections 1 and 2).">
              <Checkbox>Deacon Participation Only</Checkbox>
            </Form.Item>
            {briefSections.map((section, index) => (
              <details
                key={section.title}
                open={index === 0}
                style={{
                  border: "1px solid #d9d9d9",
                  borderRadius: 8,
                  marginBottom: 16,
                  background: "#fff",
                }}
              >
                <summary
                  style={{
                    cursor: "pointer",
                    padding: "16px 20px",
                    background: "#fafafa",
                    borderRadius: 8,
                  }}
                >
                  <span style={{ fontWeight: 600, fontSize: 17 }}>
                    {index + 1}. {section.title}
                  </span>
                  <div style={{ color: "#777", fontSize: 13, marginTop: 3 }}>
                    {sectionGuidance[section.title]}
                  </div>
                </summary>
                <div style={{ padding: "16px 20px 8px" }}>
                <Typography.Title level={5} style={{ display: section.title === "Progress and decisions" ? "block" : "none", marginTop: 0 }}>
                  {section.title}
                  {section.title === "Progress and decisions" && (
                    <Typography.Text
                      type="secondary"
                      style={{
                        marginLeft: 12,
                        fontSize: 13,
                        fontWeight: "normal",
                      }}
                    >
                      Last edited on:{" "}
                      {project.progressEditedAt
                        ?.toDate?.()
                        ?.toLocaleDateString?.() ||
                        (project.progressEditedAt instanceof Date &&
                          project.progressEditedAt.toLocaleDateString()) ||
                        "Not recorded"}
                    </Typography.Text>
                  )}
                </Typography.Title>
                {section.title === "Supporting documents" && (
                  <>
                    <Typography.Paragraph type="secondary">
                      Uploaded files and links appear in the project brief and review package. Linked files use their host’s access settings.
                    </Typography.Paragraph>
                    <ProjectAttachments orgId={orgId} projectId={projectId} user={user} canEdit={canEdit} state={attachmentState} />
                    <Typography.Title level={5}>Document links</Typography.Title>
                    <Form.List name="supportingDocuments">
                      {(fields, { add, remove }) => (
                        <Space direction="vertical" style={{ width: "100%" }}>
                          {fields.map(({ key, name, ...rest }) => (
                            <Card key={key} size="small" title={`Document ${name + 1}`} extra={<Button danger onClick={() => remove(name)}>Remove</Button>}>
                              <Form.Item {...rest} name={[name, "title"]} label="Document title" rules={[{ required: true, whitespace: true, max: 200 }]}><Input maxLength={200} /></Form.Item>
                              <Form.Item {...rest} name={[name, "url"]} label="Document link" rules={[{ required: true }, { validator: (_, value) => safeDocumentUrl(value) ? Promise.resolve() : Promise.reject(new Error("Enter a complete HTTPS link")) }]}><Input placeholder="https://…" /></Form.Item>
                              <Form.Item {...rest} name={[name, "description"]} label="Description (optional)" rules={[{ max: 500 }]}><Input.TextArea rows={2} maxLength={500} /></Form.Item>
                            </Card>
                          ))}
                          {fields.length < 20 && <Button onClick={() => add()}>+ Add document link</Button>}
                        </Space>
                      )}
                    </Form.List>
                  </>
                )}
                {section.title === "Assumptions and barriers" && (
                  <div style={{ marginBottom: 20 }}>
                    <Typography.Text strong>
                      Key assumptions and verification status
                    </Typography.Text>
                    <div style={{ marginTop: 8 }}>
                      <RowEditor
                        name="assumptionsTable"
                        columns={[
                          {
                            key: "assumption",
                            title: "Assumption",
                            max: 500,
                            width: 340,
                          },
                          {
                            key: "status",
                            title: "Verification status",
                            max: 50,
                            options: [
                              { value: "Unverified", label: "Unverified" },
                              { value: "In progress", label: "In progress" },
                              { value: "Verified", label: "Verified" },
                              { value: "Disproven", label: "Disproven" },
                            ],
                          },
                        ]}
                      />
                    </div>
                  </div>
                )}
                {section.title === "Progress and decisions" && (
                  <div style={{ marginBottom: 20 }}>
                    <Typography.Text strong>
                      Next steps and owners
                    </Typography.Text>
                    <div style={{ marginTop: 8 }}>
                      <NextStepsEditor />
                    </div>
                  </div>
                )}
                {section.fields.filter(([key]) => key !== "expectedOutcome").map(([key, label, kind, limit]) => key === "leadDeacon" ? (
                  <ProjectLeadField key={key} orgId={orgId} projectId={projectId} project={project} form={form} />
                ) : (
                  <Form.Item
                    key={key}
                    name={key}
                    label={label}
                    extra={
                      key === "links"
                        ? "Existing links are preserved here. Use the document list above for titled links, or use [title](https://example.com) here."
                        : key === "expectedOutcome"
                        ? "Be specific about what the team is expected to deliver. This is different from why the project matters."
                         : key === "projectSponsor"
                        ? "This is the person in authority who really wants this to happen and can help clear roadblocks if needed."
                        : key === "stakeholders"
                        ? "These are the people likely to be affected by the project and should be engaged in the solution."
                        : key === "teamMembers"
                        ? "Everyone else working on the project."
                        : key === "accomplishments"
                        ? "Use brief bullet points rather than prose to summarize accomplishments and progress. Start each line with -."
                        : kind === "long" && ["longDescription", "purpose", "scope", "accomplishments", "barriers", "decisionsNeeded"].includes(key)
                          ? "Formatting: **bold**, *italic*, - bullets, 1. numbered steps, ### headings, [link](https://example.com)."
                          : undefined
                    }
                    rules={
                      key === "title"
                        ? [{ required: true, whitespace: true, max: 160 }]
                        : [{ max: limit || (kind === "short" ? 160 : 4000) }]
                    }
                  >
                    {kind === "long" ? (
                      <Input.TextArea
                        rows={3}
                        maxLength={limit || 4000}
                        showCount
                      />
                    ) : (
                      <Input
                        type={kind === "date" ? "date" : "text"}
                        maxLength={
                          limit || (kind === "short" ? 160 : undefined)
                        }
                      />
                    )}
                  </Form.Item>
                ))}
                {section.title === "Schedule and outcomes" && (
                  <div style={{ marginTop: 16 }}>
                    <Typography.Title level={5} style={{ marginBottom: 4 }}>
                      Project Team Deliverables
                    </Typography.Title>
                    <Typography.Paragraph type="secondary">
                      What has the Council asked the project team to produce or accomplish?
                    </Typography.Paragraph>
                    <Row gutter={[24, 12]} align="top">
                      <Col xs={24} md={12}>
                        <Form.Item name="deliverableCategories" label="Type of deliverable">
                          <Checkbox.Group
                            options={deliverableCategories}
                            style={{ display: "flex", flexDirection: "column", gap: 8 }}
                          />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item
                          name="expectedOutcome"
                          label="Describe the expected deliverable"
                          extra="Be specific about what the team should deliver, rather than why the project matters."
                          rules={[{ max: 1000 }]}
                        >
                          <Input.TextArea rows={7} maxLength={1000} showCount />
                        </Form.Item>
                      </Col>
                    </Row>
                  </div>
                )}
                </div>
              </details>
            ))}
            <div
              style={{
                position: "sticky",
                bottom: 0,
                zIndex: 10,
                background: "#fff",
                padding: "12px 16px",
                borderTop: "1px solid #d9d9d9",
                boxShadow: "0 -3px 12px rgba(0,0,0,0.06)",
                display: "flex",
                justifyContent: "flex-end",
              }}
            >
            <Space>
              <Button type="primary" htmlType="submit" loading={busy}>
                Save brief
              </Button>
              <Button disabled={busy} onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </Space>
            </div>
          </Form>
        </Card>
      ) : (
        <>
          {canEdit && (project.visibility === "private" || project.status === "draft") && (
            <ProjectSpecialAccess key={`${orgId}/${projectId}/${user?.uid}`} orgId={orgId} projectId={projectId} />
          )}
          <ProjectBrief orgId={orgId} projectId={project.id || projectId} project={project} attachments={attachmentState.files.filter(file=>file.status === "ready")} onDownloadAttachment={file=>downloadAttachment(orgId,projectId,file,message)} notes={canReadNotes ? printNotes : null} orgName={org?.name || "Deacons"} />
          {attachmentState.error && <Alert type="error" message="Attachments could not be loaded" description={attachmentState.error} />}
          {canReadNotes && (
            <Card id="comments" style={{ marginTop: 20, scrollMarginTop: 24 }}>
              <ProjectNotes key={`${orgId}/${projectId}`} orgId={orgId} projectId={projectId} user={user} canAdd={canEdit} />
            </Card>
          )}
          {role && (
            <Card title="Lifecycle history" style={{ marginTop: 20 }}>
              <List
                size="small"
                dataSource={history}
                locale={{ emptyText: "No lifecycle events yet" }}
                renderItem={(e) => (
                  <List.Item>
                    {e.action} · {e.fromStatus} → {e.toStatus} ·{" "}
                    {e.at?.toDate?.()?.toLocaleString() || "Pending"}
                  </List.Item>
                )}
              />
              {project.evaluation && (
                <div>
                  <Typography.Title level={5}>
                    Post-project evaluation
                  </Typography.Title>
                  <p>
                    <strong>Outcome:</strong> {project.evaluation.outcome}
                  </p>
                  <p>
                    <strong>Lessons learned:</strong>{" "}
                    {project.evaluation.lessonsLearned}
                  </p>
                </div>
              )}
            </Card>
          )}
        </>
      )}
    </div>
    </ProjectNavigation>
  );
}
export default function App() {
  const user = useUser();
  if (user === undefined) return <Spin />;
  return (
    <Shell user={user}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/org/:orgId" element={<Dashboard user={user} />} />
        <Route
          path="/org/:orgId/login"
          element={<AuthPage user={user} mode="login" />}
        />
        <Route path="/org/:orgId/invite" element={<AuthPage user={user} mode="invite" />} />
        <Route
          path="/org/:orgId/register"
          element={<AuthPage user={user} mode="register" />}
        />
        <Route
          path="/org/:orgId/reset-password"
          element={<AuthPage user={user} mode="reset" />}
        />
        <Route
          path="/org/:orgId/admin/users"
          element={<AdminUsers user={user} />}
        />
        <Route path="/org/:orgId/new" element={<NewDraft user={user} />} />
        <Route
          path="/org/:orgId/projects/:projectId"
          element={<Project user={user} />}
        />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </Shell>
  );
}
