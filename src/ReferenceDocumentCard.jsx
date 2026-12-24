import { useEffect, useState } from "react";
import { App, Button, Card, Space, Typography, Upload } from "antd";
import { getMetadata, ref, uploadBytes } from "firebase/storage";
import { storage } from "./firebase";
import { validateAttachment } from "./attachmentPolicy";
import { downloadStoredAttachment } from "./ProjectAttachments";

export default function ReferenceDocumentCard({ title, canUpload }) {
  const { message } = App.useApp();
  const [availability, setAvailability] = useState("loading");
  const [operation, setOperation] = useState("");
  const filename = `${title}.pdf`;
  const path = `organizations/elmbrook/referenceDocuments/${filename}`;

  useEffect(() => {
    let current = true;
    getMetadata(ref(storage, path)).then(
      () => { if (current) setAvailability("ready"); },
      error => {
        if (current) setAvailability(error.code === "storage/object-not-found" ? "missing" : "error");
      },
    );
    return () => { current = false; };
  }, [path]);

  async function download() {
    setOperation("download");
    try {
      await downloadStoredAttachment(ref(storage, path), filename);
    } catch (error) {
      message.error(`Unable to download ${title}: ${error.message}`);
    } finally {
      setOperation("");
    }
  }

  async function upload(file) {
    setOperation("upload");
    try {
      const contentType = validateAttachment(file);
      if (contentType !== "application/pdf") throw new Error("Choose a PDF file.");
      await uploadBytes(ref(storage, path), file, { contentType, contentDisposition: "attachment" });
      setAvailability("ready");
      message.success(`${title} saved.`);
    } catch (error) {
      message.error(`Unable to upload ${title}: ${error.message}`);
    } finally {
      setOperation("");
    }
  }

  return (
    <Card size="small">
      <Space direction="vertical">
        <Typography.Text>{title}</Typography.Text>
        {availability === "ready" && (
          <Button aria-label={`Download ${title}`} onClick={download}
            loading={operation === "download"} disabled={operation === "upload"}>
            Download PDF
          </Button>
        )}
        {availability === "missing" && <Typography.Text type="secondary">Awaiting upload</Typography.Text>}
        {availability === "error" && <Typography.Text type="danger">Unable to check file</Typography.Text>}
        {availability === "loading" && <Typography.Text type="secondary">Checking file…</Typography.Text>}
        {canUpload && (availability === "ready" || availability === "missing") && (
          <Upload accept=".pdf,application/pdf" showUploadList={false} disabled={!!operation}
            beforeUpload={file => {
              void upload(file);
              return Upload.LIST_IGNORE;
            }}>
            <Button loading={operation === "upload"} disabled={!!operation}>
              {availability === "ready" ? "Replace PDF" : "Upload PDF"}
            </Button>
          </Upload>
        )}
      </Space>
    </Card>
  );
}
