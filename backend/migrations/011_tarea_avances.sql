CREATE TABLE IF NOT EXISTS tarea_avances (
  id INT AUTO_INCREMENT PRIMARY KEY,
  id_tarea INT NOT NULL,
  id_usuario INT NULL,
  accion ENUM('Diagnóstico','Desarme','Reparación','Prueba') NOT NULL,
  nota VARCHAR(1000) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_tarea_avances_tarea_fecha (id_tarea, created_at),
  CONSTRAINT fk_tarea_avances_tarea FOREIGN KEY (id_tarea) REFERENCES tareas(id) ON DELETE CASCADE,
  CONSTRAINT fk_tarea_avances_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
