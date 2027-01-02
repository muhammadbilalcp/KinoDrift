import { useState, useEffect, useRef, useMemo } from "react";
import { KinoDriftLogo } from "../components/Icons";
import OfficialAdminPanel from "../components/OfficialAdminPanel";
import { isOwnerAdmin } from "../utils/firebase";
import {
  DEFAULT_OFFICIAL_CONFIG,
  ENQUIRY_CATEGORIES,
  REPORT_CATEGORIES,
  fetchOfficialConfig,
  fetchOfficialAnnouncements,
  submitOfficialForm,
  sanitizeExternalUrl,
} from "../utils/officialData";
import "../styles/official.css";

const COMMITMENTS = [
  "Improving user experience.",
  "Maintaining transparent communication.",
  "Respecting content ownership.",
  "Protecting user privacy.",
  "Listening to community feedback.",
];

const BRAND_REPORT_ITEMS = [
  "Fake KinoDrift websites.",
  "Brand impersonation.",
  "Unauthorised logo usage.",
  "Fraudulent activities.",
  "Copyright infringement involving content we own or are authorised to represent.",
];

const ALERT_TYPES = [
  "Domain migration alerts.",
  "New website announcements.",
  "Maintenance notices.",
  "Service interruption updates.",
  "Security announcements.",
  "Important platform news.",
];

const ENQUIRY_TYPES = [
  "General enquiries.",
  "Technical support.",
  "Legal enquiries.",
  "Copyright complaints.",
  "Security reports.",
  "Business partnerships.",
  "Media enquiries.",
];

const POLICIES = [
  {
    id: "privacy",
    title: "Privacy Policy",
    paragraphs: [
      "KinoDrift collects only the account and preference data necessary to operate core platform features such as sign-in, watchlists, viewing progress, and submitted enquiries.",
      "We do not sell personal information to third parties. Messages submitted through this official page are stored solely for review and response by authorised administrators.",
    ],
  },
  {
    id: "terms",
    title: "Terms of Service",
    paragraphs: [
      "Access to KinoDrift is provided for personal, lawful use. Users are expected to respect platform integrity, account security, and applicable laws in their jurisdiction.",
      "Impersonation, automated abuse, unauthorised redistribution of KinoDrift branding, and fraudulent representation are prohibited.",
    ],
  },
  {
    id: "copyright",
    title: "Copyright Policy",
    paragraphs: [
      "KinoDrift respects content ownership and intellectual property rights. Legitimate copyright notices concerning material we own or are authorised to represent are reviewed promptly.",
      "Submit copyright complaints through the Contact Us section above by choosing Copyright complaints and including verifiable details.",
    ],
  },
  {
    id: "data",
    title: "Data Handling",
    paragraphs: [
      "Account profiles and synced preferences are stored using our configured cloud authentication and database providers. Client-side preferences remain in your browser storage where appropriate.",
      "Form submissions from KinoDrift Official are restricted so only authorised administrators can read, update, or remove submitted enquiries and reports.",
    ],
  },
  {
    id: "reporting",
    title: "Reporting Procedures",
    paragraphs: [
      "When reporting a fake website, impersonation attempt, or security concern, include the exact URL, a clear description of the issue, and any relevant supporting context.",
      "Legitimate reports are evaluated by the KinoDrift team and may lead to action through hosting providers, domain registrars, and appropriate legal channels.",
    ],
  },
];

const NAV_ITEMS = [
  ["about", "About"],
  ["announcements", "Announcements"],
  ["community", "Community"],
  ["contact", "Contact"],
  ["faq", "FAQ"],
];

export default function OfficialPage({ user, authReady, onVisitApp }) {
  const rootRef = useRef(null);
  const isAdmin = Boolean(authReady && isOwnerAdmin(user));

  const [config, setConfig] = useState(DEFAULT_OFFICIAL_CONFIG);
  const [announcements, setAnnouncements] = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [activePolicy, setActivePolicy] = useState(POLICIES[0].id);
  const [openFaq, setOpenFaq] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Admin panel state
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminTab, setAdminTab] = useState("announcements");

  // Contact / Brand Protection form state
  const [formMode, setFormMode] = useState("contact"); // contact | report
  const [formState, setFormState] = useState({
    name: "",
    email: "",
    subject: "",
    category: ENQUIRY_CATEGORIES[0],
    targetUrl: "",
    message: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");

  // Toast
  const [toast, setToast] = useState("");
  const toastTimerRef = useRef(null);

  const showToast = (msg) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(""), 2800);
  };

  useEffect(() => {
    let active = true;
    const prevTitle = document.title;
    document.title = "KinoDrift Official";

    Promise.all([fetchOfficialConfig(), fetchOfficialAnnouncements()]).then(
      ([cfgRes, annRes]) => {
        if (!active) return;
        setConfig(cfgRes.config);
        setAnnouncements(annRes.items);
        setLoadingData(false);
      },
    );

    return () => {
      active = false;
      document.title = prevTitle;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const officialDomain = sanitizeExternalUrl(config.officialDomain) || DEFAULT_OFFICIAL_CONFIG.officialDomain;
  const discordUrl = sanitizeExternalUrl(config.discordUrl);
  const telegramUrl = sanitizeExternalUrl(config.telegramUrl);

  const faqItems = useMemo(
    () => [
      {
        q: "WHAT IS KINODRIFT?",
        a: "KinoDrift is an independent digital entertainment platform.",
      },
      {
        q: "WHAT IS THE OFFICIAL WEBSITE?",
        a: `Our current official website is ${officialDomain}.`,
      },
      {
        q: "WHERE CAN I FIND DOMAIN CHANGES?",
        a: "Check this page and our verified Discord and Telegram channels.",
      },
      {
        q: "HOW DO I REPORT A FAKE WEBSITE?",
        a: "Use our Brand Protection reporting section.",
      },
      {
        q: "HOW CAN I CONTACT THE TEAM?",
        a: "Use the Contact Us section.",
      },
      {
        q: "WHERE ARE ANNOUNCEMENTS PUBLISHED?",
        a: "Official announcements are published on this page and our verified communication channels.",
      },
    ],
    [officialDomain],
  );

  const availableCategories = useMemo(() => {
    const set = new Set(announcements.map((a) => a.category).filter(Boolean));
    return ["All", ...Array.from(set)];
  }, [announcements]);

  const visibleAnnouncements = useMemo(() => {
    if (selectedCategory === "All") return announcements;
    return announcements.filter((a) => a.category === selectedCategory);
  }, [announcements, selectedCategory]);

  const scrollToSection = (id) => {
    setMobileMenuOpen(false);
    const container = rootRef.current;
    const el = container?.querySelector(`#${id}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleChannelClick = (type) => {
    const url = type === "discord" ? discordUrl : telegramUrl;
    if (url) {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    if (isAdmin) {
      setAdminTab("settings");
      setAdminOpen(true);
      return;
    }
    scrollToSection("community");
    showToast(
      `The official ${type === "discord" ? "Discord" : "Telegram"} link has not been added yet.`,
    );
  };

  const handleCopyDomain = async () => {
    try {
      await navigator.clipboard.writeText(officialDomain);
      showToast("Official domain copied.");
    } catch {
      showToast("Unable to copy automatically. Select the URL manually.");
    }
  };

  const handleOpenReportForm = () => {
    setFormMode("report");
    setFormError("");
    setFormSuccess("");
    setFormState((prev) => ({
      ...prev,
      category: REPORT_CATEGORIES[0],
      subject: prev.subject || "Brand Protection Report",
    }));
    scrollToSection("contact");
  };

  const handleSwitchFormMode = (nextMode) => {
    setFormMode(nextMode);
    setFormError("");
    setFormSuccess("");
    setFormState((prev) => ({
      ...prev,
      category:
        nextMode === "report" ? REPORT_CATEGORIES[0] : ENQUIRY_CATEGORIES[0],
    }));
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    setFormSuccess("");
    setSubmitting(true);
    try {
      await submitOfficialForm({
        ...formState,
        type: formMode,
        userUid: user?.uid || "",
      });
      setFormSuccess(
        formMode === "report"
          ? "Your Brand Protection report has been received for administrator review."
          : "Your enquiry has been received by the KinoDrift team.",
      );
      setFormState({
        name: "",
        email: "",
        subject: "",
        category:
          formMode === "report" ? REPORT_CATEGORIES[0] : ENQUIRY_CATEGORIES[0],
        targetUrl: "",
        message: "",
      });
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const activePolicyObj =
    POLICIES.find((p) => p.id === activePolicy) || POLICIES[0];

  return (
    <div className="kdo-root" ref={rootRef}>
      {/* Sticky Top Header */}
      <header className="kdo-header">
        <div className="kdo-header-inner">
          <button
            type="button"
            className="kdo-brand"
            onClick={() => scrollToSection("top")}
          >
            <span className="kdo-brand-mark">
              <KinoDriftLogo style={{ borderRadius: 7 }} />
            </span>
            <span className="kdo-brand-wordmark">KinoDrift</span>
          </button>

          <nav className="kdo-nav" aria-label="Primary">
            {NAV_ITEMS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                className="kdo-nav-link"
                onClick={() => scrollToSection(id)}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="kdo-header-actions">
            {isAdmin && (
              <button
                type="button"
                className="kdo-btn kdo-btn-secondary kdo-btn-sm"
                onClick={() => {
                  setAdminTab("announcements");
                  setAdminOpen(true);
                }}
              >
                Manage
              </button>
            )}
            <button
              type="button"
              className="kdo-btn kdo-btn-primary kdo-btn-sm"
              onClick={onVisitApp}
            >
              Visit KinoDrift
            </button>
            <button
              type="button"
              className="kdo-mobile-toggle"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                {mobileMenuOpen ? (
                  <>
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </>
                ) : (
                  <>
                    <line x1="3" y1="7" x2="21" y2="7" />
                    <line x1="3" y1="12" x2="21" y2="12" />
                    <line x1="3" y1="17" x2="21" y2="17" />
                  </>
                )}
              </svg>
            </button>
          </div>
        </div>

        <div className={`kdo-mobile-drawer${mobileMenuOpen ? " open" : ""}`}>
          {NAV_ITEMS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="kdo-mobile-drawer-link"
              onClick={() => scrollToSection(id)}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            className="kdo-btn kdo-btn-primary"
            style={{ marginTop: 14, width: "100%" }}
            onClick={() => {
              setMobileMenuOpen(false);
              onVisitApp();
            }}
          >
            Visit KinoDrift
          </button>
        </div>
      </header>

      <main id="top">
        {/* 1. HERO SECTION */}
        <section className="kdo-hero">
          <div className="kdo-container">
            <div className="kdo-hero-grid">
              <div>
                <span className="kdo-hero-kicker">Official Information Hub</span>
                <h1 className="kdo-hero-title">KINODRIFT OFFICIAL</h1>
                <p className="kdo-hero-subtitle">
                  Everything you need to know about KinoDrift. Get official
                  announcements, discover our mission, connect with our
                  community and access verified information directly from our
                  team.
                </p>
                <div className="kdo-hero-actions">
                  <button
                    type="button"
                    className="kdo-btn kdo-btn-primary"
                    onClick={() => scrollToSection("about")}
                  >
                    About Us
                  </button>
                  <button
                    type="button"
                    className="kdo-btn kdo-btn-secondary"
                    onClick={() => handleChannelClick("discord")}
                  >
                    Join Discord
                  </button>
                  <button
                    type="button"
                    className="kdo-btn kdo-btn-secondary"
                    onClick={() => handleChannelClick("telegram")}
                  >
                    Join Telegram
                  </button>
                </div>
              </div>

              <div className="kdo-hero-meta">
                <span className="kdo-hero-meta-label">Current Official Website</span>
                <a
                  href={officialDomain}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="kdo-hero-meta-domain"
                >
                  {officialDomain}
                </a>
                <p className="kdo-hero-meta-note">
                  Always verify you are using the domain listed here or
                  announced through our official channels.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 2. ABOUT US */}
        <section id="about" className="kdo-section kdo-section-alt">
          <div className="kdo-container">
            <div className="kdo-about-grid">
              <div>
                <span className="kdo-eyebrow">About Us</span>
                <h2 className="kdo-section-title">WHO WE ARE</h2>
                <div className="kdo-prose">
                  <p>
                    KinoDrift is an independent digital entertainment platform
                    built around accessibility, innovation and community.
                  </p>
                  <p>
                    What started as an idea has developed into a project focused
                    on creating a modern entertainment experience.
                  </p>
                  <p>
                    Our goal is to continuously improve the platform while
                    building a community that values transparency, reliability
                    and innovation.
                  </p>
                </div>
              </div>

              <div className="kdo-mv-stack">
                <div className="kdo-mv-item">
                  <h3 className="kdo-mv-title">OUR MISSION</h3>
                  <p className="kdo-mv-body" style={{ margin: 0 }}>
                    To create an accessible, user-friendly entertainment
                    experience while building a welcoming community.
                  </p>
                </div>
                <div className="kdo-mv-item">
                  <h3 className="kdo-mv-title">OUR VISION</h3>
                  <p className="kdo-mv-body" style={{ margin: 0 }}>
                    To establish KinoDrift as a recognised entertainment brand
                    through continuous development, responsible operations and a
                    strong community.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. OUR COMMITMENT */}
        <section id="commitment" className="kdo-section">
          <div className="kdo-container">
            <span className="kdo-eyebrow">Our Commitment</span>
            <h2 className="kdo-section-title">BUILT WITH PURPOSE.</h2>
            <div className="kdo-prose">
              <p>
                We believe a reliable platform requires more than technology. It
                requires responsibility, transparency and continuous improvement.
              </p>
              <p>We are committed to:</p>
            </div>

            <div className="kdo-numbered-list">
              {COMMITMENTS.map((text, idx) => (
                <div key={text} className="kdo-numbered-row">
                  <span className="kdo-row-index">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <span className="kdo-row-text">{text}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 4. BRAND PROTECTION */}
        <section id="brand-protection" className="kdo-section kdo-section-alt">
          <div className="kdo-container">
            <div className="kdo-split-grid">
              <div>
                <span className="kdo-eyebrow">Brand Protection</span>
                <h2 className="kdo-section-title">PROTECTING OUR IDENTITY.</h2>
                <div className="kdo-prose">
                  <p>KinoDrift takes its brand identity seriously.</p>
                  <p>
                    We do not support fraudulent websites, impersonation or
                    unauthorised use of our branding.
                  </p>
                  <p>
                    We review legitimate reports and may pursue appropriate
                    action through hosting providers, domain registrars and legal
                    channels.
                  </p>
                </div>
                <div style={{ marginTop: 30 }}>
                  <button
                    type="button"
                    className="kdo-btn kdo-btn-primary"
                    onClick={handleOpenReportForm}
                  >
                    REPORT AN ISSUE
                  </button>
                </div>
              </div>

              <div>
                <span className="kdo-eyebrow">We Welcome Reports Concerning</span>
                <ul className="kdo-clean-list">
                  {BRAND_REPORT_ITEMS.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* 5. OFFICIAL WEBSITE & DOMAIN ALERTS */}
        <section id="domains" className="kdo-section">
          <div className="kdo-container">
            <div className="kdo-section-header">
              <div>
                <span className="kdo-eyebrow">
                  Official Website &amp; Domain Alerts
                </span>
                <h2 className="kdo-section-title">
                  ALWAYS FIND THE REAL KINODRIFT.
                </h2>
                <div className="kdo-prose">
                  <p>
                    Our official communication channels are the trusted sources
                    for website announcements and important updates.
                  </p>
                  <p>
                    If our website address changes in the future, we will
                    publish verified announcements through our official channels.
                  </p>
                </div>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  className="kdo-btn kdo-btn-secondary kdo-btn-sm"
                  onClick={() => {
                    setAdminTab("settings");
                    setAdminOpen(true);
                  }}
                >
                  Edit Domain &amp; History
                </button>
              )}
            </div>

            <div className="kdo-domain-panel">
              <div>
                <div className="kdo-domain-label">Our Current Official Website</div>
                <div className="kdo-domain-url">{officialDomain}</div>
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="kdo-btn kdo-btn-secondary kdo-btn-sm"
                  onClick={handleCopyDomain}
                >
                  Copy URL
                </button>
                <a
                  href={officialDomain}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="kdo-btn kdo-btn-primary kdo-btn-sm"
                >
                  Open Website
                </a>
              </div>
            </div>

            <span className="kdo-eyebrow">Visitors Can Receive</span>
            <div className="kdo-alerts-grid">
              {ALERT_TYPES.map((item) => (
                <div key={item} className="kdo-alert-cell">
                  {item}
                </div>
              ))}
            </div>

            <span className="kdo-eyebrow">Domain History</span>
            <div className="kdo-table-wrap">
              <table className="kdo-table">
                <thead>
                  <tr>
                    <th>Domain</th>
                    <th>Status</th>
                    <th>Date</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {config.domainHistory.map((entry) => {
                    const isCurrent = String(entry.status || "")
                      .toLowerCase()
                      .includes("current");
                    return (
                      <tr key={entry.id}>
                        <td>
                          <strong>{entry.domain}</strong>
                        </td>
                        <td>
                          <span className={isCurrent ? "kdo-status-current" : ""}>
                            {entry.status}
                          </span>
                        </td>
                        <td>{entry.changedAt || "—"}</td>
                        <td>{entry.note || "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* 6. ANNOUNCEMENTS */}
        <section id="announcements" className="kdo-section kdo-section-alt">
          <div className="kdo-container">
            <div className="kdo-section-header">
              <div>
                <span className="kdo-eyebrow">Announcements</span>
                <h2 className="kdo-section-title">
                  WHAT&rsquo;S HAPPENING AT KINODRIFT?
                </h2>
                <div className="kdo-prose">
                  <p>Welcome to the official announcement centre.</p>
                  <p>
                    Find updates directly from the KinoDrift team, including
                    platform developments, maintenance announcements, domain
                    changes and important notices.
                  </p>
                </div>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  className="kdo-btn kdo-btn-primary kdo-btn-sm"
                  onClick={() => {
                    setAdminTab("announcements");
                    setAdminOpen(true);
                  }}
                >
                  Publish / Edit Announcements
                </button>
              )}
            </div>

            {availableCategories.length > 1 && (
              <div className="kdo-filter-row" role="tablist" aria-label="Filter announcements">
                {availableCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={selectedCategory === cat}
                    className={`kdo-filter-btn${selectedCategory === cat ? " active" : ""}`}
                    onClick={() => setSelectedCategory(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}

            {loadingData ? (
              <div className="kdo-empty-state">Loading official announcements…</div>
            ) : visibleAnnouncements.length === 0 ? (
              <div className="kdo-empty-state">
                No official announcements have been published yet. Check back
                here or follow our verified community channels for future
                updates.
              </div>
            ) : (
              <div className="kdo-announcement-grid">
                {visibleAnnouncements.map((item) => (
                  <article key={item.id} className="kdo-announcement-card">
                    <div className="kdo-meta-line">
                      <span className="kdo-announcement-cat">
                        {item.category || "General Notice"}
                      </span>
                      <span>{item.date || "Undated"}</span>
                    </div>
                    <h3 className="kdo-announcement-title">{item.title}</h3>
                    <p className="kdo-announcement-body">{item.description}</p>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 7. COMMUNITY */}
        <section id="community" className="kdo-section">
          <div className="kdo-container">
            <div className="kdo-section-header" style={{ marginBottom: 16 }}>
              <div>
                <span className="kdo-eyebrow">Community</span>
                <h2 className="kdo-section-title">
                  JOIN THE KINODRIFT COMMUNITY.
                </h2>
                <div className="kdo-prose">
                  <p>
                    KinoDrift is more than a website. It&rsquo;s a growing
                    community.
                  </p>
                  <p>
                    Connect with us, stay informed and participate in
                    discussions.
                  </p>
                </div>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  className="kdo-btn kdo-btn-secondary kdo-btn-sm"
                  onClick={() => {
                    setAdminTab("settings");
                    setAdminOpen(true);
                  }}
                >
                  Configure Channel Links
                </button>
              )}
            </div>

            <div className="kdo-channel-grid">
              <div className="kdo-channel-card">
                <div>
                  <h3 className="kdo-channel-name">DISCORD</h3>
                  <p className="kdo-channel-desc">
                    Join our official Discord server for community discussions,
                    announcements and support.
                  </p>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                  {discordUrl ? (
                    <a
                      href={discordUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="kdo-btn kdo-btn-primary"
                    >
                      Join Discord
                    </a>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="kdo-btn kdo-btn-secondary"
                        onClick={() => handleChannelClick("discord")}
                      >
                        Join Discord
                      </button>
                      <span className="kdo-channel-unconfigured">
                        {isAdmin ? "Set link in Manage → Domain & Channels" : "Official invite link pending update"}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="kdo-channel-card">
                <div>
                  <h3 className="kdo-channel-name">TELEGRAM</h3>
                  <p className="kdo-channel-desc">
                    Follow our Telegram channel for important updates, domain
                    announcements and official notices.
                  </p>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                  {telegramUrl ? (
                    <a
                      href={telegramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="kdo-btn kdo-btn-primary"
                    >
                      Join Telegram
                    </a>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="kdo-btn kdo-btn-secondary"
                        onClick={() => handleChannelClick("telegram")}
                      >
                        Join Telegram
                      </button>
                      <span className="kdo-channel-unconfigured">
                        {isAdmin ? "Set link in Manage → Domain & Channels" : "Official channel link pending update"}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 8. CONTACT US */}
        <section id="contact" className="kdo-section kdo-section-alt">
          <div className="kdo-container">
            <div className="kdo-split-grid">
              <div>
                <span className="kdo-eyebrow">Contact Us</span>
                <h2 className="kdo-section-title">GET IN TOUCH.</h2>
                <div className="kdo-prose" style={{ marginBottom: 28 }}>
                  <p>
                    Have a question, suggestion, complaint or business proposal?
                    We&rsquo;d like to hear from you.
                  </p>
                </div>

                <ul className="kdo-clean-list">
                  {ENQUIRY_TYPES.map((type) => (
                    <li key={type}>{type}</li>
                  ))}
                </ul>

                {(config.contactEmail || config.contactNote) && (
                  <div className="kdo-contact-direct">
                    {config.contactEmail && (
                      <div style={{ marginBottom: 6 }}>
                        Direct contact: <strong>{config.contactEmail}</strong>
                      </div>
                    )}
                    {config.contactNote && <div>{config.contactNote}</div>}
                  </div>
                )}
              </div>

              <div>
                <div className="kdo-form-tabs" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={formMode === "contact"}
                    className={`kdo-form-tab${formMode === "contact" ? " active" : ""}`}
                    onClick={() => handleSwitchFormMode("contact")}
                  >
                    Contact Enquiry
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={formMode === "report"}
                    className={`kdo-form-tab${formMode === "report" ? " active" : ""}`}
                    onClick={() => handleSwitchFormMode("report")}
                  >
                    Brand Protection Report
                  </button>
                </div>

                <form className="kdo-form" onSubmit={handleFormSubmit}>
                  {formError && (
                    <div className="kdo-feedback kdo-feedback-error" role="alert">
                      {formError}
                    </div>
                  )}
                  {formSuccess && (
                    <div className="kdo-feedback kdo-feedback-success" role="status">
                      {formSuccess}
                    </div>
                  )}

                  <div className="kdo-form-row">
                    <div className="kdo-field">
                      <label htmlFor="kd-name">Name</label>
                      <input
                        id="kd-name"
                        className="kdo-input"
                        value={formState.name}
                        onChange={(e) =>
                          setFormState({ ...formState, name: e.target.value })
                        }
                        maxLength={120}
                        required
                      />
                    </div>
                    <div className="kdo-field">
                      <label htmlFor="kd-email">Email</label>
                      <input
                        id="kd-email"
                        type="email"
                        className="kdo-input"
                        value={formState.email}
                        onChange={(e) =>
                          setFormState({ ...formState, email: e.target.value })
                        }
                        maxLength={160}
                        required
                      />
                    </div>
                  </div>

                  <div className="kdo-form-row">
                    <div className="kdo-field">
                      <label htmlFor="kd-subject">Subject</label>
                      <input
                        id="kd-subject"
                        className="kdo-input"
                        value={formState.subject}
                        onChange={(e) =>
                          setFormState({ ...formState, subject: e.target.value })
                        }
                        maxLength={180}
                        required
                      />
                    </div>
                    <div className="kdo-field">
                      <label htmlFor="kd-category">Enquiry Category</label>
                      <select
                        id="kd-category"
                        className="kdo-select"
                        value={formState.category}
                        onChange={(e) =>
                          setFormState({ ...formState, category: e.target.value })
                        }
                        required
                      >
                        {(formMode === "report"
                          ? REPORT_CATEGORIES
                          : ENQUIRY_CATEGORIES
                        ).map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {formMode === "report" && (
                    <div className="kdo-field">
                      <label htmlFor="kd-target-url">
                        Suspected Website or Link (Optional)
                      </label>
                      <input
                        id="kd-target-url"
                        className="kdo-input"
                        placeholder="https://example.com"
                        value={formState.targetUrl}
                        onChange={(e) =>
                          setFormState({
                            ...formState,
                            targetUrl: e.target.value,
                          })
                        }
                        maxLength={400}
                      />
                    </div>
                  )}

                  <div className="kdo-field">
                    <label htmlFor="kd-message">Message</label>
                    <textarea
                      id="kd-message"
                      className="kdo-textarea"
                      value={formState.message}
                      onChange={(e) =>
                        setFormState({ ...formState, message: e.target.value })
                      }
                      maxLength={4000}
                      required
                    />
                  </div>

                  <div>
                    <button
                      type="submit"
                      className="kdo-btn kdo-btn-primary"
                      disabled={submitting}
                    >
                      {submitting
                        ? "Submitting..."
                        : formMode === "report"
                          ? "Submit Report"
                          : "Send Message"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </section>

        {/* 9. TRANSPARENCY & POLICIES */}
        <section id="policies" className="kdo-section">
          <div className="kdo-container">
            <span className="kdo-eyebrow">Transparency &amp; Policies</span>
            <h2 className="kdo-section-title">
              CLEAR INFORMATION. HONEST OPERATIONS.
            </h2>
            <div className="kdo-prose">
              <p>
                We believe our visitors deserve to understand how our platform
                operates.
              </p>
            </div>

            <div className="kdo-policy-layout">
              <div className="kdo-policy-nav" role="tablist" aria-label="Policies">
                {POLICIES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="tab"
                    aria-selected={activePolicy === p.id}
                    className={`kdo-policy-btn${activePolicy === p.id ? " active" : ""}`}
                    onClick={() => setActivePolicy(p.id)}
                  >
                    {p.title}
                  </button>
                ))}
              </div>

              <div className="kdo-policy-panel" role="tabpanel">
                <h3 className="kdo-policy-heading">{activePolicyObj.title}</h3>
                {activePolicyObj.paragraphs.map((text) => (
                  <p key={text}>{text}</p>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 10. FAQ */}
        <section id="faq" className="kdo-section kdo-section-alt">
          <div className="kdo-container">
            <span className="kdo-eyebrow">FAQ</span>
            <h2 className="kdo-section-title">FREQUENTLY ASKED QUESTIONS</h2>

            <div className="kdo-faq-list">
              {faqItems.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className="kdo-faq-item">
                    <button
                      type="button"
                      className="kdo-faq-q"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    >
                      <span>{item.q}</span>
                      <span className="kdo-faq-sign" aria-hidden="true">
                        {isOpen ? "−" : "+"}
                      </span>
                    </button>
                    {isOpen && <div className="kdo-faq-a">{item.a}</div>}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 11. FINAL SECTION */}
        <section className="kdo-final">
          <div className="kdo-container">
            <h2 className="kdo-final-title">
              STAY CONNECTED. STAY INFORMED.
            </h2>
            <div className="kdo-final-copy">
              <p>Thank you for being part of the KinoDrift journey.</p>
              <p>
                Follow our official channels to stay updated on everything
                happening across KinoDrift.
              </p>
            </div>
            <div className="kdo-hero-actions">
              <button
                type="button"
                className="kdo-btn kdo-btn-primary"
                onClick={onVisitApp}
              >
                Visit KinoDrift
              </button>
              <button
                type="button"
                className="kdo-btn kdo-btn-secondary"
                onClick={() => handleChannelClick("discord")}
              >
                Join Discord
              </button>
              <button
                type="button"
                className="kdo-btn kdo-btn-secondary"
                onClick={() => handleChannelClick("telegram")}
              >
                Join Telegram
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="kdo-footer">
        <div className="kdo-container">
          <div className="kdo-footer-inner">
            <div>KinoDrift Official · {officialDomain}</div>
            <div className="kdo-footer-links">
              <button
                type="button"
                className="kdo-footer-link"
                onClick={() => scrollToSection("brand-protection")}
              >
                Brand Protection
              </button>
              <button
                type="button"
                className="kdo-footer-link"
                onClick={() => scrollToSection("policies")}
              >
                Policies
              </button>
              <button
                type="button"
                className="kdo-footer-link"
                onClick={() => scrollToSection("contact")}
              >
                Contact
              </button>
              {isAdmin && (
                <button
                  type="button"
                  className="kdo-footer-link"
                  onClick={() => {
                    setAdminTab("submissions");
                    setAdminOpen(true);
                  }}
                >
                  Admin Review
                </button>
              )}
            </div>
          </div>
        </div>
      </footer>

      {/* Admin Management Drawer — strictly gated by isOwnerAdmin(user) */}
      {isAdmin && adminOpen && (
        <OfficialAdminPanel
          user={user}
          initialTab={adminTab}
          config={config}
          announcements={announcements}
          onConfigSaved={setConfig}
          onAnnouncementsChanged={setAnnouncements}
          onClose={() => setAdminOpen(false)}
          onToast={showToast}
        />
      )}

      {toast && (
        <div className="kdo-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
