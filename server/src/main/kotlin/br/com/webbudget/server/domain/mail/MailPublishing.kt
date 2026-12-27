package br.com.webbudget.server.domain.mail

import org.springframework.context.ApplicationEventPublisher

fun ApplicationEventPublisher.publishMail(message: MailMessage) = publishEvent(MailMessageRequested(message))
