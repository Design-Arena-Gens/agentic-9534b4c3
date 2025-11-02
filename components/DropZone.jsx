"use client";

import { useCallback } from "react";
import { useDropzone } from "react-dropzone";

export default function DropZone({ onDrop, disabled }) {
  const handleDrop = useCallback((acceptedFiles) => {
    const zips = acceptedFiles.filter(f => /\.zip$/i.test(f.name));
    onDrop(zips.length ? [zips[0]] : acceptedFiles);
  }, [onDrop]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: handleDrop,
    multiple: false,
    disabled,
    accept: { 'application/zip': ['.zip'] }
  });

  return (
    <div className={`dropzone ${isDragActive ? 'active' : ''}`} {...getRootProps()}>
      <input {...getInputProps()} />
      <p>Drag and drop your Python project .zip here, or click to select</p>
    </div>
  );
}
