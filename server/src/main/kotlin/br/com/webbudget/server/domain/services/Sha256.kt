package br.com.webbudget.server.domain.services

import java.security.MessageDigest
import java.util.HexFormat

fun sha256Hex(bytes: ByteArray): String = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes))
